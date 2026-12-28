import type { GetAplicationContext } from '@/modules/application/application/get-aplication-context'
import type { SubscriptionItem } from '@/modules/application/domain/entities/subscription-item'
import { resolveLineEntitlement } from '@/modules/thinkzap/domain/connector-trial'
import { thinkzapError } from '@/modules/thinkzap/errors/catalog'

export type CallInstallation = {
  domainId: string
  /** Host do portal como gravado na instalação. */
  domain: string
  appId: string
}

export interface CallInstallationReader {
  find(domain: string, appCode: string): Promise<CallInstallation | null>
}

/** `null` = o Bitrix não confirmou o token. */
export interface BitrixIdentityReader {
  currentUserId(domain: string, accessToken: string): Promise<string | null>
}

export type CallAgentCredentials = { domain: string; accessToken: string }

export type CallAgent = CallInstallation & { bitrixUserId: string }

export type CallLine = {
  subscriptionItemId: string
  name: string
  instanceId: string
  instanceToken: string
  /** Todos os atendentes, para esconder o cartão de quem não atendeu. */
  agentUserIds: string[]
}

/**
 * Quem é o usuário e quais linhas ele atende.
 *
 * Não usa o JWT do app de propósito: ele não expira e o login aceita o id informado
 * pelo navegador quando o Bitrix não responde. Aqui o token entregue permite ligar
 * pelo número do cliente, então só vale o que o próprio Bitrix confirmar, e o
 * portal consultado é o gravado na instalação, nunca o host enviado.
 */
export class CallAgentAccess {
  constructor(
    private readonly installations: CallInstallationReader,
    private readonly identity: BitrixIdentityReader,
    private readonly getAplicationContext: Pick<
      GetAplicationContext,
      'execute'
    >,
    private readonly appCode: string,
    private readonly callsAllowed: (domain: string) => boolean,
  ) {}

  async authenticate(credentials: CallAgentCredentials): Promise<CallAgent> {
    const installation = await this.installations.find(
      credentials.domain,
      this.appCode,
    )
    const bitrixUserId = installation
      ? await this.identity.currentUserId(
          installation.domain,
          credentials.accessToken,
        )
      : null

    if (!installation || !bitrixUserId) {
      throw thinkzapError('thinkzap.call.identity_unconfirmed')
    }

    return { ...installation, bitrixUserId }
  }

  async listLines(agent: CallAgent): Promise<CallLine[]> {
    if (!this.callsAllowed(agent.domain)) return []

    const context = await this.getAplicationContext.execute({
      domainId: agent.domainId,
      appCode: this.appCode,
    })
    const now = new Date()

    return context.subscriptions
      .filter(
        subscription => resolveLineEntitlement(subscription, now) === 'active',
      )
      .flatMap(subscription => subscription.items)
      .flatMap(item => toCallLine(item, agent.bitrixUserId))
  }

  async assertLine(
    agent: CallAgent,
    subscriptionItemId: string,
  ): Promise<CallLine> {
    const lines = await this.listLines(agent)
    const line = lines.find(l => l.subscriptionItemId === subscriptionItemId)
    if (!line) throw thinkzapError('thinkzap.call.line_denied')
    return line
  }
}

function toCallLine(item: SubscriptionItem, bitrixUserId: string): CallLine[] {
  if (item.metadata.provider !== 'ZAPI') return []
  if (!item.settings.callsEnabled) return []
  if (!item.settings.callAgentUserIds.includes(bitrixUserId)) return []

  return [
    {
      subscriptionItemId: item.id,
      name: item.name,
      instanceId: item.metadata.zApiInstanceId,
      instanceToken: item.metadata.zApiInstanceToken,
      agentUserIds: item.settings.callAgentUserIds,
    },
  ]
}
