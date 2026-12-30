import type {
  CallAgent,
  CallAgentAccess,
  CallLine,
} from '@/modules/thinkzap/application/calls/call-agent-access'
import type { CallRepository } from '@/modules/thinkzap/domain/repositories/call.repository'
import {
  callPhoneVariants,
  subscriptionItemIdFromLineNumber,
} from '@/modules/thinkzap/domain/value-objects/call-phone'
import { thinkzapError } from '@/modules/thinkzap/errors/catalog'
import { AppError } from '@/shared/domain/errors/app-error'

export interface CallPublisher {
  /** Entrega só às conexões autenticadas daquele usuário. */
  publish(
    appId: string,
    bitrixUserId: string,
    event: 'call:start' | 'call:denied',
    payload: Record<string, string>,
    /** Hora do clique: é dela que conta o prazo para reentregar. */
    clickedAt?: number,
  ): void
}

export type CrmCallClick = {
  domain: string
  accessToken: string
  userId: string
  lineNumber: string
  bitrixCallId: string
  phone: string
}

/**
 * Clique no telefone dentro do CRM (`ONEXTERNALCALLSTART`).
 *
 * A rota é pública e o ThinkZap não guarda o `application_token`, então o que
 * autentica o evento é o access token que veio nele: o Bitrix tem que confirmar
 * que pertence a quem o evento diz que clicou.
 */
export class StartOutboundCall {
  constructor(
    private readonly access: Pick<
      CallAgentAccess,
      'authenticate' | 'assertLine'
    >,
    private readonly calls: Pick<CallRepository, 'claimOutbound'>,
    private readonly publisher: CallPublisher,
  ) {}

  async execute(click: CrmCallClick): Promise<{ handled: boolean }> {
    // Antes das consultas ao Bitrix, que levam segundos.
    const clickedAt = Date.now()
    const subscriptionItemId = subscriptionItemIdFromLineNumber(
      click.lineNumber,
    )
    // Número de saída de outro provedor de telefonia do portal.
    if (!subscriptionItemId) return { handled: false }

    const agent = await this.access.authenticate(click)
    if (agent.bitrixUserId !== click.userId) {
      throw thinkzapError('thinkzap.call.identity_unconfirmed')
    }

    const line = await this.lineOf(agent, subscriptionItemId)
    if (!line) {
      this.publisher.publish(agent.appId, agent.bitrixUserId, 'call:denied', {
        bitrixCallId: click.bitrixCallId,
      })
      return { handled: false }
    }

    const phone = callPhoneVariants(click.phone)[0]!
    // Aberta já aqui para a varredura finalizar se nenhuma aba estiver ouvindo.
    await this.calls.claimOutbound({
      appId: agent.appId,
      subscriptionItemId: line.subscriptionItemId,
      zapiInstanceId: line.instanceId,
      bitrixCallId: click.bitrixCallId,
      bitrixUserId: agent.bitrixUserId,
      phone,
    })
    this.publisher.publish(
      agent.appId,
      agent.bitrixUserId,
      'call:start',
      {
        subscriptionItemId: line.subscriptionItemId,
        bitrixCallId: click.bitrixCallId,
        phone,
      },
      clickedAt,
    )

    return { handled: true }
  }

  private async lineOf(
    agent: CallAgent,
    subscriptionItemId: string,
  ): Promise<CallLine | null> {
    try {
      return await this.access.assertLine(agent, subscriptionItemId)
    } catch (error) {
      if (
        error instanceof AppError &&
        error.errorCode === 'thinkzap.call.line_denied'
      ) {
        return null
      }
      throw error
    }
  }
}
