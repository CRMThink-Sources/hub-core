import { describe, expect, it, vi } from 'vitest'
import { ProcessCallEvent, type CallEventTelephony } from './process-call-event'
import type {
  CallRepository,
  ThinkzapCallRecord,
} from '@/modules/thinkzap/domain/repositories/call.repository'

const URL = 'https://v2.temp-file.download/calls/i/c.mp3'

const record = (
  over: Partial<ThinkzapCallRecord> = {},
): ThinkzapCallRecord => ({
  id: 'c1',
  appId: 'app-1',
  subscriptionItemId: 'i1',
  zapiInstanceId: 'Z-1',
  zapiCallId: 'ZC',
  bitrixCallId: 'BX',
  bitrixUserId: '7',
  direction: 'OUTBOUND',
  phone: '554399999999',
  activeAt: new Date(),
  endedAt: new Date(),
  finishedAt: new Date(),
  createdAt: new Date(),
  ...over,
})

const settings = {
  callsEnabled: true,
  callRecordingEnabled: true,
  callAgentUserIds: ['9'],
}

function makeSut(
  options: {
    call?: ThinkzapCallRecord | null
    settings?: typeof settings
  } = {},
) {
  const calls = {
    findByZapiCallId: vi
      .fn<CallRepository['findByZapiCallId']>()
      .mockResolvedValue(options.call === undefined ? record() : options.call),
    claimFinish: vi.fn<CallRepository['claimFinish']>().mockResolvedValue(true),
    releaseFinish: vi.fn<CallRepository['releaseFinish']>(),
  }
  const telephony = {
    finish: vi.fn<CallEventTelephony['finish']>(),
    attachRecord: vi.fn<CallEventTelephony['attachRecord']>(),
  }
  const sut = new ProcessCallEvent({
    calls,
    openSession: () =>
      Promise.resolve({
        telephony,
        lineSettings: () => Promise.resolve(options.settings ?? settings),
      }),
  })
  return { sut, calls, telephony }
}

const ended = {
  notification: 'CALL_ENDED',
  instanceId: 'Z-1',
  callId: 'ZC',
  callDuration: 25,
  callRecordingUrl: URL,
}
const missed = { notification: 'CALL_MISSED', instanceId: 'Z-1', callId: 'ZC' }
const open = () => record({ finishedAt: null, activeAt: null })

describe('gravação', () => {
  it('anexa à ligação já encerrada, sem encerrar de novo', async () => {
    const { sut, telephony } = makeSut()

    await sut.execute(ended)

    expect(telephony.attachRecord).toHaveBeenCalledWith('BX', URL)
    expect(telephony.finish).not.toHaveBeenCalled()
  })

  it('registro aberto: encerra com a duração do aviso e anexa', async () => {
    const { sut, telephony } = makeSut({ call: open() })

    await sut.execute(ended)

    expect(telephony.finish).toHaveBeenCalledWith({
      bitrixCallId: 'BX',
      userId: '7',
      duration: 25,
      statusCode: 200,
    })
    expect(telephony.attachRecord).toHaveBeenCalled()
  })

  it('chave desligada: não anexa', async () => {
    const { sut, telephony } = makeSut({
      settings: { ...settings, callRecordingEnabled: false },
    })

    await sut.execute(ended)

    expect(telephony.attachRecord).not.toHaveBeenCalled()
  })

  it('aviso sem gravação não faz nada', async () => {
    const { sut, telephony } = makeSut({ call: open() })

    await sut.execute({ ...ended, callRecordingUrl: undefined })

    expect(telephony.finish).not.toHaveBeenCalled()
    expect(telephony.attachRecord).not.toHaveBeenCalled()
  })

  it('chamada desconhecida é ignorada', async () => {
    const { sut, telephony } = makeSut({ call: null })

    await sut.execute(ended)

    expect(telephony.attachRecord).not.toHaveBeenCalled()
  })

  it('registro ainda sem id do Bitrix: falha para tentar de novo', async () => {
    const { sut } = makeSut({ call: record({ bitrixCallId: null }) })

    await expect(sut.execute(ended)).rejects.toThrow()
  })

  it('falha ao anexar não leva o link no erro', async () => {
    const { sut, telephony } = makeSut()
    telephony.attachRecord.mockRejectedValue(new Error(`recusado: ${URL}`))

    const error = await sut.execute(ended).catch((e: unknown) => e as Error)

    expect(error).toBeInstanceOf(Error)
    const cause = (error as Error).cause as Error | undefined
    expect(`${(error as Error).message} ${cause?.message}`).not.toContain(
      'temp-file',
    )
  })
})

describe('chamada perdida', () => {
  it('encerra como não atendida, pelo primeiro atendente', async () => {
    const { sut, telephony } = makeSut({
      call: { ...open(), bitrixUserId: null },
    })

    await sut.execute(missed)

    expect(telephony.finish).toHaveBeenCalledWith({
      bitrixCallId: 'BX',
      userId: '9',
      duration: 0,
      statusCode: 304,
    })
  })

  it('já encerrada: nada a fazer', async () => {
    const { sut, telephony } = makeSut()

    await sut.execute(missed)

    expect(telephony.finish).not.toHaveBeenCalled()
  })

  it('devolve o registro quando o Bitrix recusa o encerramento', async () => {
    const { sut, calls, telephony } = makeSut({ call: open() })
    telephony.finish.mockRejectedValue(new Error('502'))

    await expect(sut.execute(missed)).rejects.toThrow()
    expect(calls.releaseFinish).toHaveBeenCalledWith('c1')
  })
})
