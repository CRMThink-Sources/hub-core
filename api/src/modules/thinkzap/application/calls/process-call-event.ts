import type { TelephonyGateway } from '@/modules/thinkzap/application/calls/call-telephony'
import type {
  CallRepository,
  ThinkzapCallRecord,
} from '@/modules/thinkzap/domain/repositories/call.repository'
import type { ConnectorSettings } from '@/modules/thinkzap/domain/value-objects/connector-settings'
import { thinkzapError } from '@/modules/thinkzap/errors/catalog'

export type CallEventTelephony = Pick<TelephonyGateway, 'finish'> & {
  attachRecord(bitrixCallId: string, url: string): Promise<void>
}

type LineSettings = Pick<
  ConnectorSettings,
  'callsEnabled' | 'callRecordingEnabled' | 'callAgentUserIds'
>

/** `null` = instalação sem credencial (app removido): não há onde anexar. */
export type CallEventSession = {
  telephony: CallEventTelephony
  lineSettings(zapiInstanceId: string): Promise<LineSettings | null>
}

export type CallNotice = {
  notification: string
  instanceId: string
  callId?: string
  callDuration?: number
  callRecordingUrl?: string
}

/**
 * Efeitos do aviso de fim de ligação da Z-API: encerra o registro que o navegador
 * deixou aberto e anexa a gravação. Repetir é seguro — o encerramento é
 * reivindicado no banco e o Bitrix substitui a gravação.
 */
export class ProcessCallEvent {
  constructor(
    private readonly deps: {
      calls: Pick<
        CallRepository,
        'findByZapiCallId' | 'claimFinish' | 'releaseFinish'
      >
      openSession(appId: string): Promise<CallEventSession | null>
      now?: () => Date
    },
  ) {}

  /** Devolve o que foi feito, para o log do job. */
  async execute(notice: CallNotice): Promise<string> {
    const missed = notice.notification === 'CALL_MISSED'
    const url = notice.callRecordingUrl
    if (!notice.callId || (!missed && notice.notification !== 'CALL_ENDED')) {
      return 'aviso sem efeito'
    }
    if (!missed && !url) return 'encerrada sem gravação'

    const call = await this.deps.calls.findByZapiCallId(
      notice.instanceId,
      notice.callId,
    )
    if (!call) return 'ligação não registrada pelo ThinkZap'
    if (missed && call.finishedAt) return 'registro já encerrado'

    const session = await this.deps.openSession(call.appId)
    if (!session) return 'instalação sem credencial do Bitrix'
    const settings = await session.lineSettings(call.zapiInstanceId)

    // Sem isto, o registro na telefonia ainda não voltou: o job tenta de novo.
    const { bitrixCallId } = call
    if (!bitrixCallId) throw failed('registro ainda sem id no Bitrix')

    if (!call.finishedAt) {
      await this.finish(
        { ...call, bitrixCallId },
        session.telephony,
        // Na recebida que ninguém atendeu não há usuário na chamada.
        call.bitrixUserId ?? settings?.callAgentUserIds[0],
        missed ? 0 : (notice.callDuration ?? 0),
        missed ? 304 : 200,
      )
    }

    if (missed || !url) return 'registro encerrado como não atendida'
    if (!settings?.callsEnabled || !settings.callRecordingEnabled) {
      return 'gravação desligada na linha'
    }

    try {
      await session.telephony.attachRecord(bitrixCallId, url)
    } catch (error) {
      throw failed(reasonOf(error))
    }
    return 'gravação anexada'
  }

  private async finish(
    call: ThinkzapCallRecord & { bitrixCallId: string },
    telephony: CallEventTelephony,
    userId: string | undefined,
    duration: number,
    statusCode: 200 | 304,
  ): Promise<void> {
    if (!userId) throw failed('linha sem atendente para encerrar o registro')
    const now = this.deps.now?.() ?? new Date()
    if (!(await this.deps.calls.claimFinish(call.id, now))) return

    try {
      await telephony.finish({
        bitrixCallId: call.bitrixCallId,
        userId,
        duration,
        statusCode,
      })
    } catch (error) {
      await this.deps.calls.releaseFinish(call.id)
      throw failed(reasonOf(error))
    }
  }
}

/** O erro do Bitrix pode citar o link, que abre sem senha. */
function reasonOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/https?:[^\s"']+/g, '[link]')
}

function failed(reason: string) {
  return thinkzapError('thinkzap.call.recording_failed', new Error(reason))
}
