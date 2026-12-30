import { describe, expect, it, vi } from 'vitest'
import { StartOutboundCall, type CallPublisher } from './start-outbound-call'
import type { CallAgentAccess } from './call-agent-access'
import type { CallRepository } from '@/modules/thinkzap/domain/repositories/call.repository'
import { thinkzapError } from '@/modules/thinkzap/errors/catalog'

const agent = {
  domainId: 'd1',
  domain: 'portal.bitrix24.com.br',
  appId: 'app-1',
  bitrixUserId: '7',
}

const click = {
  domain: 'portal.bitrix24.com.br',
  accessToken: 'AT',
  userId: '7',
  lineNumber: 'THINKZAP-i1',
  bitrixCallId: 'BX',
  phone: '+554388092447',
}

function makeSut() {
  const authenticate = vi
    .fn<CallAgentAccess['authenticate']>()
    .mockResolvedValue(agent)
  const assertLine = vi.fn<CallAgentAccess['assertLine']>().mockResolvedValue({
    subscriptionItemId: 'i1',
    name: 'Comercial',
    instanceId: 'Z-1',
    instanceToken: 'TOKEN',
    agentUserIds: ['7'],
  })
  const claimOutbound = vi.fn<CallRepository['claimOutbound']>()
  const publish = vi.fn<CallPublisher['publish']>()
  const sut = new StartOutboundCall(
    { authenticate, assertLine },
    { claimOutbound },
    { publish },
  )
  return { sut, authenticate, assertLine, claimOutbound, publish }
}

describe('StartOutboundCall', () => {
  it('abre a chamada e entrega o clique só a quem clicou', async () => {
    const { sut, claimOutbound, publish } = makeSut()

    await expect(sut.execute(click)).resolves.toEqual({ handled: true })

    expect(claimOutbound).toHaveBeenCalledWith({
      appId: 'app-1',
      subscriptionItemId: 'i1',
      zapiInstanceId: 'Z-1',
      bitrixCallId: 'BX',
      bitrixUserId: '7',
      phone: '+5543988092447',
    })
    expect(publish).toHaveBeenCalledWith(
      'app-1',
      '7',
      'call:start',
      {
        subscriptionItemId: 'i1',
        bitrixCallId: 'BX',
        phone: '+5543988092447',
      },
      expect.any(Number),
    )
  })

  it('token que o Bitrix não confirma não publica nada', async () => {
    const { sut, authenticate, claimOutbound, publish } = makeSut()
    authenticate.mockRejectedValue(
      thinkzapError('thinkzap.call.identity_unconfirmed'),
    )

    await expect(sut.execute(click)).rejects.toMatchObject({
      errorCode: 'thinkzap.call.identity_unconfirmed',
    })
    expect(claimOutbound).not.toHaveBeenCalled()
    expect(publish).not.toHaveBeenCalled()
  })

  it('token de outro usuário não vale para o usuário do evento', async () => {
    const { sut, publish } = makeSut()

    await expect(sut.execute({ ...click, userId: '9' })).rejects.toMatchObject({
      errorCode: 'thinkzap.call.identity_unconfirmed',
    })
    expect(publish).not.toHaveBeenCalled()
  })

  it('avisa quem clicou quando não é atendente da linha', async () => {
    const { sut, assertLine, claimOutbound, publish } = makeSut()
    assertLine.mockRejectedValue(thinkzapError('thinkzap.call.line_denied'))

    await expect(sut.execute(click)).resolves.toEqual({ handled: false })

    expect(claimOutbound).not.toHaveBeenCalled()
    expect(publish).toHaveBeenCalledWith('app-1', '7', 'call:denied', {
      bitrixCallId: 'BX',
    })
  })

  it('ignora clique em número de saída que não é do ThinkZap', async () => {
    const { sut, authenticate } = makeSut()

    await expect(
      sut.execute({ ...click, lineNumber: 'PABX-1' }),
    ).resolves.toEqual({ handled: false })
    expect(authenticate).not.toHaveBeenCalled()
  })
})
