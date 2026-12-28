import { describe, expect, it, vi } from 'vitest'
import { CallTelephony, type TelephonyGateway } from './call-telephony'
import type { CallAgent, CallAgentAccess } from './call-agent-access'
import type {
  CallRepository,
  ThinkzapCallRecord,
} from '@/modules/thinkzap/domain/repositories/call.repository'

const agent: CallAgent = {
  domainId: 'd1',
  domain: 'portal.bitrix24.com.br',
  appId: 'app-1',
  bitrixUserId: '7',
}

const record = (
  over: Partial<ThinkzapCallRecord> = {},
): ThinkzapCallRecord => ({
  id: 'c1',
  appId: 'app-1',
  subscriptionItemId: 'i1',
  zapiInstanceId: 'Z-1',
  zapiCallId: 'ZC',
  bitrixCallId: 'BX',
  bitrixUserId: null,
  direction: 'INBOUND',
  phone: '+5543988092447',
  activeAt: null,
  endedAt: null,
  finishedAt: null,
  createdAt: new Date('2026-12-23T12:00:00Z'),
  ...over,
})

function makeSut(
  options: {
    call?: ThinkzapCallRecord
    created?: boolean
    finishClaimed?: boolean
    now?: Date
  } = {},
) {
  const call = options.call ?? record()
  const claimed = { call, created: options.created ?? true }
  const calls = {
    claimInbound: vi
      .fn<CallRepository['claimInbound']>()
      .mockResolvedValue(claimed),
    claimOutbound: vi
      .fn<CallRepository['claimOutbound']>()
      .mockResolvedValue(claimed),
    findById: vi.fn<CallRepository['findById']>().mockResolvedValue(call),
    discard: vi.fn<CallRepository['discard']>(),
    findByZapiCallId: vi.fn<CallRepository['findByZapiCallId']>(),
    attachBitrixCallId: vi.fn<CallRepository['attachBitrixCallId']>(),
    attachZapiCallId: vi.fn<CallRepository['attachZapiCallId']>(),
    markActive: vi.fn<CallRepository['markActive']>(),
    claimFinish: vi
      .fn<CallRepository['claimFinish']>()
      .mockResolvedValue(options.finishClaimed ?? true),
    releaseFinish: vi.fn<CallRepository['releaseFinish']>(),
    findUnfinishedCreatedBefore:
      vi.fn<CallRepository['findUnfinishedCreatedBefore']>(),
  }
  const telephony = {
    findCrmEntity: vi
      .fn<TelephonyGateway['findCrmEntity']>()
      .mockResolvedValue(null),
    register: vi.fn<TelephonyGateway['register']>().mockResolvedValue('BX'),
    show: vi.fn<TelephonyGateway['show']>(),
    hide: vi.fn<TelephonyGateway['hide']>(),
    finish: vi.fn<TelephonyGateway['finish']>(),
  }
  const assertLine = vi.fn<CallAgentAccess['assertLine']>().mockResolvedValue({
    subscriptionItemId: 'i1',
    name: 'Comercial',
    instanceId: 'Z-1',
    instanceToken: 'TOKEN',
    agentUserIds: ['7', '8', '9'],
  })

  const sut = new CallTelephony(
    { assertLine },
    calls,
    telephony,
    () => options.now ?? new Date('2026-12-23T12:01:00Z'),
  )
  return { sut, calls, telephony, assertLine }
}

const incoming = {
  subscriptionItemId: 'i1',
  zapiCallId: 'ZC',
  phone: '554388092447',
}

describe('CallTelephony — recebida', () => {
  it('registra uma vez, vinculada ao contato achado pela forma com o nono dígito', async () => {
    const { sut, calls, telephony } = makeSut({
      call: record({ bitrixCallId: null }),
    })
    telephony.findCrmEntity.mockResolvedValue({ type: 'CONTACT', id: 9448 })

    await expect(sut.incoming(agent, incoming)).resolves.toEqual({
      callId: 'c1',
      bitrixCallId: 'BX',
    })

    expect(telephony.findCrmEntity).toHaveBeenCalledWith([
      '+5543988092447',
      '+554388092447',
    ])
    expect(telephony.register).toHaveBeenCalledWith({
      userId: '7',
      phone: '+5543988092447',
      lineNumber: 'THINKZAP-i1',
      entity: { type: 'CONTACT', id: 9448 },
    })
    expect(calls.attachBitrixCallId).toHaveBeenCalledWith('c1', 'BX')
  })

  it('evento repetido só mostra o cartão, sem registrar de novo', async () => {
    const { sut, telephony } = makeSut({ created: false })

    await sut.incoming(agent, incoming)

    expect(telephony.register).not.toHaveBeenCalled()
    expect(telephony.show).toHaveBeenCalledWith('BX', '7')
  })

  it('não mostra o cartão de chamada já atendida', async () => {
    const { sut, telephony } = makeSut({
      created: false,
      call: record({ activeAt: new Date(), bitrixUserId: '8' }),
    })

    await sut.incoming(agent, incoming)

    expect(telephony.show).not.toHaveBeenCalled()
  })

  it('registra sem contato quando a busca no CRM falha', async () => {
    const { sut, telephony } = makeSut()
    telephony.findCrmEntity.mockRejectedValue(new Error('crm fora'))

    await sut.incoming(agent, incoming)

    expect(telephony.register).toHaveBeenCalledWith(
      expect.objectContaining({ entity: null }),
    )
  })

  it('descarta a chamada quando o registro falha, para a repetição registrar', async () => {
    const { sut, calls, telephony } = makeSut()
    telephony.register.mockRejectedValue(new Error('bitrix fora'))

    await expect(sut.incoming(agent, incoming)).rejects.toMatchObject({
      errorCode: 'thinkzap.call.telephony_failed',
    })
    expect(calls.discard).toHaveBeenCalledWith('c1')
  })
})

describe('CallTelephony — efetuada', () => {
  it('reaproveita o CALL_ID do clique e anota o id da operadora', async () => {
    const { sut, calls, telephony } = makeSut({
      call: record({ direction: 'OUTBOUND', zapiCallId: null }),
    })

    await sut.outgoing(agent, { ...incoming, bitrixCallId: 'BX' })

    expect(calls.claimOutbound).toHaveBeenCalledWith(
      expect.objectContaining({ bitrixCallId: 'BX', bitrixUserId: '7' }),
    )
    expect(calls.attachZapiCallId).toHaveBeenCalledWith('c1', 'ZC')
    expect(telephony.register).not.toHaveBeenCalled()
  })
})

describe('CallTelephony — discagem que não começou', () => {
  it('abre a chamada sem o id da operadora', async () => {
    const { sut, calls } = makeSut()

    await sut.outgoing(agent, {
      subscriptionItemId: 'i1',
      phone: '+5543988092447',
      bitrixCallId: 'BX',
    })

    expect(calls.claimOutbound).toHaveBeenCalled()
    expect(calls.attachZapiCallId).not.toHaveBeenCalled()
  })
})

describe('CallTelephony — CALL_ID alheio', () => {
  it('não anota chamada de outra instalação', async () => {
    const { sut, calls } = makeSut({ call: record({ appId: 'outro' }) })

    await expect(
      sut.outgoing(agent, { ...incoming, bitrixCallId: 'BX' }),
    ).rejects.toMatchObject({ errorCode: 'thinkzap.call.line_denied' })
    expect(calls.attachZapiCallId).not.toHaveBeenCalled()
  })
})

describe('CallTelephony — atendimento', () => {
  it('esconde o cartão dos outros atendentes', async () => {
    const { sut, calls, telephony } = makeSut()
    calls.findById
      .mockResolvedValueOnce(record())
      .mockResolvedValueOnce(
        record({ activeAt: new Date(), bitrixUserId: '7' }),
      )

    await sut.active(agent, 'c1')

    expect(telephony.hide).toHaveBeenCalledWith('BX', ['8', '9'])
  })

  it('quem perdeu a corrida não esconde o cartão de quem atendeu', async () => {
    const { sut, telephony } = makeSut({
      call: record({ activeAt: new Date(), bitrixUserId: '8' }),
    })

    await sut.active(agent, 'c1')

    expect(telephony.hide).not.toHaveBeenCalled()
  })

  it('recusa chamada de outra instalação', async () => {
    const { sut, calls } = makeSut({ call: record({ appId: 'outro' }) })

    await expect(sut.active(agent, 'c1')).rejects.toMatchObject({
      errorCode: 'thinkzap.call.line_denied',
    })
    expect(calls.markActive).not.toHaveBeenCalled()
  })
})

describe('CallTelephony — encerramento', () => {
  it('atendida vai como 200 com a duração da conversa', async () => {
    const { sut, telephony } = makeSut({
      call: record({
        activeAt: new Date('2026-12-23T12:00:18Z'),
        bitrixUserId: '7',
      }),
    })

    await sut.end(agent, 'c1', { refused: false })

    expect(telephony.finish).toHaveBeenCalledWith({
      bitrixCallId: 'BX',
      userId: '7',
      duration: 42,
      statusCode: 200,
    })
  })

  it.each([
    [false, 304],
    [true, 603],
  ])('não atendida (recusada=%s) vai como %i', async (refused, statusCode) => {
    const { sut, telephony } = makeSut()

    await sut.end(agent, 'c1', { refused })

    expect(telephony.finish).toHaveBeenCalledWith({
      bitrixCallId: 'BX',
      userId: '7',
      duration: 0,
      statusCode,
    })
  })

  it('ignorada com outros atendentes não encerra o registro', async () => {
    const { sut, calls, telephony } = makeSut()

    await expect(
      sut.end(agent, 'c1', { refused: true, dismissed: true }),
    ).resolves.toEqual({ finished: true })

    expect(calls.claimFinish).not.toHaveBeenCalled()
    expect(telephony.finish).not.toHaveBeenCalled()
  })

  it('ignorada pelo único atendente vai como recusada', async () => {
    const { sut, telephony, assertLine } = makeSut()
    assertLine.mockResolvedValue({
      subscriptionItemId: 'i1',
      name: 'Comercial',
      instanceId: 'Z-1',
      instanceToken: 'TOKEN',
      agentUserIds: ['7'],
    })

    await sut.end(agent, 'c1', { refused: true, dismissed: true })

    expect(telephony.finish).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 603 }),
    )
  })

  it('encerramento repetido não vai duas vezes à telefonia', async () => {
    const { sut, telephony } = makeSut({ finishClaimed: false })

    await sut.end(agent, 'c1', { refused: false })

    expect(telephony.finish).not.toHaveBeenCalled()
  })

  it('ignora o fim informado por quem não atendeu', async () => {
    const { sut, calls } = makeSut({
      call: record({ activeAt: new Date(), bitrixUserId: '8' }),
    })

    await sut.end(agent, 'c1', { refused: false })

    expect(calls.claimFinish).not.toHaveBeenCalled()
  })

  it('devolve a chamada à fila enquanto o registro não respondeu', async () => {
    const { sut, calls, telephony } = makeSut({
      call: record({ bitrixCallId: null }),
    })

    await expect(sut.end(agent, 'c1', { refused: false })).resolves.toEqual({
      finished: false,
    })
    expect(calls.releaseFinish).toHaveBeenCalledWith('c1')
    expect(telephony.finish).not.toHaveBeenCalled()
  })

  it('devolve a chamada à fila quando o Bitrix recusa o encerramento', async () => {
    const { sut, calls, telephony } = makeSut()
    telephony.finish.mockRejectedValue(new Error('bitrix fora'))

    await expect(
      sut.end(agent, 'c1', { refused: false }),
    ).rejects.toMatchObject({ errorCode: 'thinkzap.call.telephony_failed' })
    expect(calls.releaseFinish).toHaveBeenCalledWith('c1')
  })
})
