import { SubscriptionItem } from '@/modules/application/domain/entities/subscription-item'
import { SubscriptionItemRepository } from '@/modules/application/domain/repositories/subscription-item.repository'
import { ConnectorSettings } from '@/modules/thinkzap/domain/value-objects/connector-settings'
import { mergeConnectorSettings } from '@/modules/thinkzap/domain/value-objects/connector-settings.schema'
import { apiLogger } from '@/shared/infra/logger'
import { isValidDailyAmount } from '@/modules/thinkzap/domain/daily-send-limit'
import {
  isValidCadenceAmount,
  isValidCadenceConfig,
} from '@/modules/thinkzap/domain/send-cadence'
import { externalLineNumber } from '@/modules/thinkzap/domain/value-objects/call-phone'
import {
  logThinkzapError,
  thinkzapError,
} from '@/modules/thinkzap/errors/catalog'
import { RenameLineOnProviderUseCase } from './rename-line-on-provider.use-case'

export type UpdateLineSettingsInput = {
  item: SubscriptionItem
  // Host do portal: prefixo do nome na Z-API.
  domainName: string
  appId: string
  name?: string
  settings?: Partial<ConnectorSettings>
  /**
   * Se a instalação pode ativar o Cadenciador (flag do caminho unificado da
   * outbox). Ausente = indisponível.
   */
  cadenceAvailable?: boolean
  /** Se o ambiente habilita ligações. Ausente = indisponível. */
  callsAvailable?: boolean
}

const CADENCE_KEYS = [
  'cadenceEnabled',
  'cadenceMaxMessages',
  'cadenceWindowMinutes',
  'cadencePauseEnabled',
  'cadencePauseMinutes',
  'cadenceCountDeviceMessages',
] as const

/**
 * A cadência só existe na linha não oficial (Z-API). Ligada, exige N e D inteiros
 * >= 1; com a pausa ligada, também P.
 *
 * Como o limite diário, valida o **resultado** do merge: ligar o toggle sem mandar
 * os valores vale se a linha já os tem gravados.
 *
 * Ativar depende da flag do caminho unificado — sem ela as origens síncronas não
 * passam pela fila e a cadência não teria como segurá-las. Desligar ou editar com
 * a cadência desligada continua permitido.
 */
function assertCadencePatch(
  item: SubscriptionItem,
  patch: Partial<ConnectorSettings> | undefined,
  cadenceAvailable: boolean,
): void {
  if (!patch) return
  if (!CADENCE_KEYS.some(key => key in patch)) return

  if (item.metadata.provider !== 'ZAPI') {
    throw thinkzapError('thinkzap.line.cadence_invalid')
  }

  for (const key of [
    'cadenceMaxMessages',
    'cadenceWindowMinutes',
    'cadencePauseMinutes',
  ] as const) {
    const value = patch[key]
    if (value !== undefined && value !== null && !isValidCadenceAmount(value)) {
      throw thinkzapError('thinkzap.line.cadence_invalid')
    }
  }

  const merged = { ...item.settings, ...patch }
  if (!isValidCadenceConfig(merged)) {
    throw thinkzapError('thinkzap.line.cadence_invalid')
  }

  if (merged.cadenceEnabled && !cadenceAvailable) {
    throw thinkzapError('thinkzap.line.cadence_unavailable')
  }
}

/**
 * O limite diário só existe na linha não oficial (Z-API) e, ligado, exige inteiro > 0.
 *
 * Valida o **resultado** do merge, não só o patch: ligar o toggle sem mandar o valor
 * é válido se a linha já tem um limite gravado, e inválido se não tem.
 */
function assertDailyLimitPatch(
  item: SubscriptionItem,
  patch: Partial<ConnectorSettings> | undefined,
): void {
  if (!patch) return
  const touchesLimit = 'dailyLimitEnabled' in patch || 'dailyLimit' in patch
  if (!touchesLimit) return

  if (item.metadata.provider !== 'ZAPI') {
    throw thinkzapError('thinkzap.line.daily_limit_invalid')
  }

  if (
    patch.dailyLimit !== undefined &&
    patch.dailyLimit !== null &&
    !isValidDailyAmount(patch.dailyLimit)
  ) {
    throw thinkzapError('thinkzap.line.daily_limit_invalid')
  }

  const merged = { ...item.settings, ...patch }
  if (merged.dailyLimitEnabled && !isValidDailyAmount(merged.dailyLimit)) {
    throw thinkzapError('thinkzap.line.daily_limit_invalid')
  }
}

/**
 * Ligações só existem na linha não oficial (Z-API) e, ligadas, exigem ao menos um
 * atendente: sem nenhum, a chamada recebida não tocaria para ninguém.
 *
 * Como nos limites, valida o resultado do merge. Ativar depende da flag do
 * ambiente; desligar continua permitido sem ela.
 */
function assertCallsPatch(
  item: SubscriptionItem,
  patch: Partial<ConnectorSettings> | undefined,
  callsAvailable: boolean,
): void {
  if (!patch) return
  const touchesCalls =
    'callsEnabled' in patch ||
    'callAgentUserIds' in patch ||
    'callRecordingEnabled' in patch
  if (!touchesCalls) return

  if (item.metadata.provider !== 'ZAPI') {
    throw thinkzapError('thinkzap.line.provider_unsupported')
  }

  const merged = { ...item.settings, ...patch }
  if (!merged.callsEnabled) return

  if (merged.callAgentUserIds.length === 0) {
    throw thinkzapError('thinkzap.line.calls_without_agent')
  }

  if (!callsAvailable) {
    throw thinkzapError('thinkzap.line.calls_unavailable')
  }
}

/**
 * Liga/desliga, na Z-API, a notificação das mensagens enviadas pelo próprio número.
 * Porta estreita para o teste não precisar do client inteiro.
 */
export type NotifySentByMeGateway = {
  updateNotifySentByMe(
    instanceId: string,
    token: string,
    enabled: boolean,
  ): Promise<void>
}

/**
 * Põe ou tira a linha dos números de saída do Bitrix. Registrar a que já existe
 * e remover a que não existe não são erros.
 */
export type CallLineRegistrar = {
  register(number: string, name: string): Promise<void>
  unregister(number: string): Promise<void>
}

/**
 * Instala no portal o que faz a ligação funcionar fora da tela do app: a página
 * de fundo, a aba do cartão e o evento do clique no telefone. Pode ser repetida.
 */
export type CallBindingsInstaller = {
  install(): Promise<void>
}

export class UpdateLineSettings {
  constructor(
    private readonly renameLineOnProvider: RenameLineOnProviderUseCase,
    private readonly items: SubscriptionItemRepository,
    private readonly notifySentByMe: NotifySentByMeGateway,
    private readonly callLines: CallLineRegistrar,
    private readonly callBindings: CallBindingsInstaller,
  ) {}

  async execute(input: UpdateLineSettingsInput): Promise<void> {
    // Antes de qualquer escrita: limite inválido não pode deixar o nome gravado pela metade.
    assertDailyLimitPatch(input.item, input.settings)
    assertCadencePatch(
      input.item,
      input.settings,
      input.cadenceAvailable === true,
    )
    assertCallsPatch(input.item, input.settings, input.callsAvailable === true)

    /**
     * Também antes de qualquer escrita, e **estrito** — o oposto do rename. Toggle
     * gravado ligado sem a Z-API entregar os eventos é um recurso "ligado" que nunca
     * funciona; falhar aqui deixa tudo como estava, nome incluso.
     */
    await this.syncSentByMe(input.item, input.settings)

    // Também estrito: sem o número de saída e sem a página de fundo, a ligação
    // ficaria "ativada" e não funcionaria.
    await this.setUpTelephony(input)

    // O item é a fonte do nome para todo provider; o provider só recebe espelho.
    if (input.name !== undefined) {
      await this.items.updateSubscriptionItem(input.item.id, {
        name: input.name,
      })

      // Espelho Z-API depois da fonte e tolerante a falha; HubMessage não expõe rename.
      if (input.item.metadata.provider === 'ZAPI') {
        const { zApiInstanceId, zApiInstanceToken } = input.item.metadata

        try {
          await this.renameLineOnProvider.execute({
            zApiInstanceId,
            zApiInstanceToken,
            domainName: input.domainName,
            name: input.name,
          })
        } catch (error) {
          logThinkzapError(
            apiLogger,
            'thinkzap.zapi.instance_update_failed',
            {
              app: 'thinkzap',
              subscriptionItemId: input.item.id,
              zApiInstanceId,
              name: input.name,
              err: error,
            },
            {
              msg: 'Nome da linha não foi espelhado na Z-API — o item já tem o nome novo',
            },
          )
        }
      }
    }

    const patch = input.settings
    if (patch === undefined || Object.keys(patch).length === 0) return

    await this.items.updateSubscriptionItem(input.item.id, {
      settings: mergeConnectorSettings(input.item.settings, patch),
    })

    await this.unregisterCallLine(input.item, patch)
  }

  /**
   * Depois de gravar e sem desfazer nada: as ligações já estão desligadas, e uma
   * linha sobrando na lista do Bitrix não as religa.
   */
  private async unregisterCallLine(
    item: SubscriptionItem,
    patch: Partial<ConnectorSettings>,
  ): Promise<void> {
    if (patch.callsEnabled !== false || !item.settings.callsEnabled) return

    try {
      await this.callLines.unregister(externalLineNumber(item.id))
    } catch (error) {
      logThinkzapError(
        apiLogger,
        'thinkzap.line.calls_unregistration_failed',
        { app: 'thinkzap', subscriptionItemId: item.id, err: error },
        { msg: 'Linha continua na lista de números de saída do Bitrix' },
      )
    }
  }

  private async setUpTelephony(input: UpdateLineSettingsInput): Promise<void> {
    const patch = input.settings
    if (!patch) return
    if (!('callsEnabled' in patch || 'callAgentUserIds' in patch)) return
    if (!{ ...input.item.settings, ...patch }.callsEnabled) return

    try {
      await this.callLines.register(
        externalLineNumber(input.item.id),
        input.name ?? input.item.name,
      )
      // Na ativação, e não só na instalação do app: o portal que já tinha o
      // ThinkZap nunca passaria por ela. Desativar não remove, porque vale para
      // todas as linhas.
      await this.callBindings.install()
    } catch (error) {
      logThinkzapError(
        apiLogger,
        'thinkzap.line.calls_registration_failed',
        { app: 'thinkzap', subscriptionItemId: input.item.id, err: error },
        {
          msg: 'Telefonia da linha não registrada no portal — nada foi gravado',
        },
      )
      throw thinkzapError('thinkzap.line.calls_registration_failed')
    }
  }

  /**
   * A notificação de "enviadas por mim" da Z-API serve a dois recursos: o
   * espelhamento do aparelho e as ligações (sem ela o fim de uma efetuada não
   * chega). Só desliga quando nenhum dos dois a usa; o espelhamento continua
   * descartando pela própria chave.
   */
  private async syncSentByMe(
    item: SubscriptionItem,
    patch: Partial<ConnectorSettings> | undefined,
  ): Promise<void> {
    if (!patch) return
    const mirror = patch.deviceMessageMirrorEnabled

    if (item.metadata.provider !== 'ZAPI') {
      if (mirror === undefined) return
      throw thinkzapError('thinkzap.line.provider_unsupported')
    }

    const merged = { ...item.settings, ...patch }
    const wanted = Boolean(
      merged.deviceMessageMirrorEnabled || merged.callsEnabled,
    )
    const current = Boolean(
      item.settings.deviceMessageMirrorEnabled || item.settings.callsEnabled,
    )
    // Linha com ligações ativadas antes desta regra está "certa" no item e errada
    // na Z-API: ligar as ligações ou a gravação reenvia.
    const resend =
      patch.callsEnabled === true || patch.callRecordingEnabled === true

    // Sem mudança, sem chamada: salvar o mesmo valor não pode depender da Z-API.
    if (wanted === current && !(wanted && resend)) return

    const { zApiInstanceId, zApiInstanceToken } = item.metadata
    try {
      await this.notifySentByMe.updateNotifySentByMe(
        zApiInstanceId,
        zApiInstanceToken,
        wanted,
      )
    } catch (error) {
      logThinkzapError(
        apiLogger,
        'thinkzap.zapi.notify_sent_by_me_failed',
        {
          app: 'thinkzap',
          subscriptionItemId: item.id,
          zApiInstanceId,
          enabled: wanted,
          err: error,
        },
        {
          msg: 'Notificação de enviadas não alterada na Z-API — nada foi gravado',
        },
      )
      throw error
    }
  }
}
