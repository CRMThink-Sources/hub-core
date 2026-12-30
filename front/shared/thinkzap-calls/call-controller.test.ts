import { describe, expect, it, vi } from 'vitest'
import {
  createCallController,
  type CallClient,
  type CallsApi,
} from './call-controller'

const texts = {
  micDenied: 'libere o microfone',
  callFailed: 'não foi possível ligar',
  lineDenied: 'sem permissão na linha',
  noConnection: 'sem conexão',
  notReady: 'clique de novo',
}

function makeSut({ mic = true }: { mic?: boolean } = {}) {
  const api = {
    incoming: vi
      .fn<CallsApi['incoming']>()
      .mockResolvedValue({ callId: 'c1', bitrixCallId: 'BX' }),
    outgoing: vi
      .fn<CallsApi['outgoing']>()
      .mockResolvedValue({ callId: 'c2', bitrixCallId: 'BX' }),
    active: vi.fn<CallsApi['active']>().mockResolvedValue(undefined),
    end: vi.fn<CallsApi['end']>().mockResolvedValue({ finished: true }),
  }
  const client = {
    accept: vi.fn<CallClient['accept']>(),
    reject: vi.fn<CallClient['reject']>(),
    mute: vi.fn<CallClient['mute']>(),
    makeCall: vi.fn<CallClient['makeCall']>(),
    isConnected: vi.fn<CallClient['isConnected']>().mockReturnValue(true),
  }
  const card = vi.fn()
  const report = vi.fn()
  const controller = createCallController({
    api,
    card,
    client: lineId => (lineId === 'i1' ? client : undefined),
    mic: () => Promise.resolve(mic),
    texts,
    report,
    wait: () => Promise.resolve(),
  })
  return { controller, api, client, card, report }
}

const ringing = { callId: 'Z1', from: '554388092447@s.whatsapp.net' }
const click = {
  subscriptionItemId: 'i1',
  bitrixCallId: 'BX',
  phone: '+5543988092447',
}
const state = (uiState: string) => ['CallCardSetUiState', { uiState }]

describe('estado do cartão', () => {
  it.each([
    ['incoming', 'incoming'],
    // Já discando: `outgoing` mostraria o botão "Ligar".
    ['outgoing', 'connectingOutgoing'],
  ])('cartão %s abre como %s', async (direction, uiState) => {
    const { controller, card } = makeSut()

    await controller.cardEvent('initialized', {
      CALL_DIRECTION: direction,
      LINE_NUMBER: 'THINKZAP-i1',
    })

    expect(card.mock.calls).toEqual([state(uiState)])
  })

  it.each(['sip-line-1', '', undefined])(
    'não mexe no cartão de outra telefonia (linha %s)',
    async lineNumber => {
      const { controller, card } = makeSut()

      await controller.cardEvent('initialized', {
        CALL_DIRECTION: 'outgoing',
        LINE_NUMBER: lineNumber,
      })

      expect(card).not.toHaveBeenCalled()
    },
  )
})

describe('recebida', () => {
  it('atende quando há microfone', async () => {
    const { controller, client, api } = makeSut()
    await controller.incoming('i1', ringing)

    await controller.cardEvent('answerButtonClick')

    expect(client.accept).toHaveBeenCalledWith('Z1')
    expect(api.incoming).toHaveBeenCalledWith({
      subscriptionItemId: 'i1',
      zapiCallId: 'Z1',
      phone: '554388092447@s.whatsapp.net',
    })
  })

  it('não atende muda quando o microfone é negado', async () => {
    const { controller, client, card } = makeSut({ mic: false })
    await controller.incoming('i1', ringing)

    await controller.cardEvent('answerButtonClick')

    expect(client.accept).not.toHaveBeenCalled()
    expect(card).toHaveBeenCalledWith('CallCardSetCardTitle', {
      title: texts.micDenied,
    })
  })

  it('repete enquanto o registro não voltou', async () => {
    const { controller, api } = makeSut()
    api.incoming.mockResolvedValueOnce({ callId: 'c1', bitrixCallId: null })

    await controller.incoming('i1', ringing)

    expect(api.incoming).toHaveBeenCalledTimes(2)
  })

  it('conversa e encerramento, uma vez cada, com eventos em dobro', async () => {
    const { controller, api, card } = makeSut()
    await controller.incoming('i1', ringing)
    await controller.cardEvent('answerButtonClick')

    await controller.state('i1', 'Z1', 'active')
    await controller.state('i1', 'Z1', 'active')
    await controller.terminated('i1', 'Z1')
    await controller.terminated('i1', 'Z1')

    expect(api.active).toHaveBeenCalledTimes(1)
    expect(api.end).toHaveBeenCalledTimes(1)
    expect(api.end).toHaveBeenCalledWith('c1', { refused: false })
    expect(card).toHaveBeenCalledWith(...state('connected'))
    expect(card).toHaveBeenLastCalledWith(...state('idle'))
  })

  it('recusa vai como recusada', async () => {
    const { controller, client, api } = makeSut()
    await controller.incoming('i1', ringing)

    await controller.cardEvent('skipButtonClick')
    await controller.terminated('i1', 'Z1')

    expect(client.reject).toHaveBeenCalledWith('Z1')
    expect(api.end).toHaveBeenCalledWith('c1', { refused: true })
  })

  it('ignorar: a operadora só dispensa, o cartão fecha e a página fica livre', async () => {
    const { controller, api, card } = makeSut()
    await controller.incoming('i1', ringing)
    await controller.cardEvent('skipButtonClick')

    await controller.dismissed('i1', 'Z1')
    await controller.dismissed('i1', 'Z1')

    expect(card).toHaveBeenLastCalledWith('CallCardClose', {})
    expect(api.end).toHaveBeenCalledTimes(1)
    expect(api.end).toHaveBeenCalledWith('c1', {
      refused: true,
      dismissed: true,
    })

    await controller.incoming('i1', { ...ringing, callId: 'Z9' })
    expect(api.incoming).toHaveBeenCalledTimes(2)
  })

  it('a chamada ignorada não volta se a operadora repetir o toque', async () => {
    const { controller, api } = makeSut()
    await controller.incoming('i1', ringing)
    await controller.cardEvent('skipButtonClick')
    await controller.dismissed('i1', 'Z1')

    await controller.incoming('i1', ringing)

    expect(api.incoming).toHaveBeenCalledTimes(1)
  })

  it('dispensa que não partiu daqui não fecha o cartão', async () => {
    const { controller, api, card } = makeSut()
    await controller.incoming('i1', ringing)

    await controller.dismissed('i1', 'Z1')

    expect(card).not.toHaveBeenCalled()
    expect(api.end).not.toHaveBeenCalled()
  })

  it('atendida por outro some sem encerrar o registro', async () => {
    const { controller, api, card } = makeSut()
    await controller.incoming('i1', ringing)

    controller.claimed('i1', 'Z1')
    await controller.terminated('i1', 'Z1')

    expect(api.end).not.toHaveBeenCalled()
    expect(card).toHaveBeenCalledWith('CallCardClose', {})
  })

  it('repete o encerramento enquanto o servidor não conseguiu finalizar', async () => {
    const { controller, api } = makeSut()
    api.end.mockResolvedValueOnce({ finished: false })
    await controller.incoming('i1', ringing)

    await controller.terminated('i1', 'Z1')

    expect(api.end).toHaveBeenCalledTimes(2)
  })
})

describe('efetuada', () => {
  it('disca só com dígitos e anota o id da operadora', async () => {
    const { controller, client, api } = makeSut()

    await controller.start(click)
    await controller.outgoing('i1', { callId: 'Z2' })

    expect(client.makeCall).toHaveBeenCalledWith('5543988092447')
    expect(api.outgoing).toHaveBeenLastCalledWith({
      ...click,
      zapiCallId: 'Z2',
    })
  })

  it('número sem WhatsApp: informa e finaliza como não completada', async () => {
    const { controller, api, card } = makeSut()
    await controller.start(click)

    await controller.makeError('i1')

    expect(card).toHaveBeenCalledWith(...state('error'))
    expect(card).toHaveBeenCalledWith('CallCardSetCardTitle', {
      title: texts.callFailed,
    })
    expect(api.end).toHaveBeenCalledWith('c2', { refused: false })
  })

  it('microfone negado não disca e finaliza', async () => {
    const { controller, client, api } = makeSut({ mic: false })

    await controller.start(click)

    expect(client.makeCall).not.toHaveBeenCalled()
    expect(api.end).toHaveBeenCalledWith('c2', { refused: false })
  })

  it('desligar antes do id da operadora encerra e derruba a discagem', async () => {
    const { controller, client, api } = makeSut()
    await controller.start(click)

    await controller.cardEvent('hangupButtonClick')
    await controller.outgoing('i1', { callId: 'Z2' })

    expect(api.end).toHaveBeenCalledWith('c2', { refused: false })
    expect(client.reject).toHaveBeenCalledWith('Z2')
  })

  it('avisa quem clicou sem permissão na linha', () => {
    const { controller, card } = makeSut()

    controller.denied('BX')

    expect(card).toHaveBeenCalledWith('CallCardSetCardTitle', {
      title: texts.lineDenied,
    })
  })
})

describe('discagem', () => {
  it('só disca depois que a conexão com a Z-API abre', async () => {
    const { controller, client } = makeSut()
    client.isConnected.mockReturnValueOnce(false).mockReturnValueOnce(false)

    await controller.start(click)

    expect(client.isConnected).toHaveBeenCalledTimes(4)
    expect(client.makeCall).toHaveBeenCalledTimes(1)
  })

  it('sem conexão: avisa no cartão e finaliza, sem discar', async () => {
    const { controller, client, api, card } = makeSut()
    client.isConnected.mockReturnValue(false)

    await controller.start(click)

    expect(client.makeCall).not.toHaveBeenCalled()
    expect(card).toHaveBeenCalledWith(...state('error'))
    expect(api.end).toHaveBeenCalledWith('c2', { refused: false })
  })

  it('mostra o cartão discando mesmo sem o Bitrix informar a linha', async () => {
    const { controller, card } = makeSut()

    await controller.start(click)

    expect(card).toHaveBeenCalledWith(...state('connectingOutgoing'))
  })
})

describe('botão Fechar', () => {
  it('fecha o cartão, encerra e libera o próximo clique', async () => {
    const { controller, client, api, card } = makeSut()
    await controller.start(click)

    await controller.cardEvent('closeButtonClick')
    await controller.start(click)

    expect(card).toHaveBeenCalledWith('CallCardClose', {})
    expect(api.end).toHaveBeenCalledWith('c2', { refused: false })
    expect(client.makeCall).toHaveBeenCalledTimes(2)
  })

  it('fecha o cartão de erro, já sem chamada', async () => {
    const { controller, card } = makeSut()

    await controller.cardEvent('closeButtonClick')

    expect(card).toHaveBeenCalledWith('CallCardClose', {})
  })
})

describe('situação para a aba do cartão', () => {
  const status = (kind: string) => ({ bitrixCallId: 'BX', kind })

  it('discando, em andamento e encerrada', async () => {
    const { controller, report } = makeSut()

    await controller.start(click)
    await controller.outgoing('i1', { callId: 'Z2' })
    await controller.state('i1', 'Z2', 'active')
    await controller.terminated('i1', 'Z2')

    expect(report.mock.calls).toEqual([
      [status('dialing')],
      [status('ongoing')],
      [status('ended')],
    ])
  })

  it('sem conexão: diz o motivo, também no título', async () => {
    const { controller, client, card, report } = makeSut()
    client.isConnected.mockReturnValue(false)

    await controller.start(click)

    expect(report).toHaveBeenLastCalledWith(status('noConnection'))
    expect(card).toHaveBeenCalledWith('CallCardSetCardTitle', {
      title: texts.noConnection,
    })
  })

  it('microfone negado e linha sem permissão', async () => {
    const { controller, report } = makeSut({ mic: false })

    await controller.start(click)
    expect(report).toHaveBeenLastCalledWith(status('micDenied'))

    controller.denied('BX')
    expect(report).toHaveBeenLastCalledWith(status('lineDenied'))
  })
})

describe('clique que chegou tarde', () => {
  it('não disca, avisa para clicar de novo e finaliza', async () => {
    const { controller, client, api, card, report } = makeSut()

    await controller.expired(click)

    expect(client.makeCall).not.toHaveBeenCalled()
    expect(card).toHaveBeenCalledWith('CallCardSetCardTitle', {
      title: texts.notReady,
    })
    expect(report).toHaveBeenCalledWith({
      bitrixCallId: 'BX',
      kind: 'notReady',
    })
    expect(api.end).toHaveBeenCalledWith('c2', { refused: false })
  })

  it('não interrompe a chamada em curso', async () => {
    const { controller, api } = makeSut()
    await controller.start(click)

    await controller.expired({ ...click, bitrixCallId: 'OUTRA' })

    expect(api.end).not.toHaveBeenCalled()
  })
})

describe('fim da efetuada', () => {
  const last = { bitrixCallId: 'BX', kind: 'notAnswered' }

  it('terminou sem ninguém atender: não atendida', async () => {
    const { controller, report } = makeSut()
    await controller.start(click)
    await controller.outgoing('i1', { callId: 'Z2' })

    await controller.terminated('i1', 'Z2')

    expect(report).toHaveBeenLastCalledWith(last)
  })

  it('desligada antes do id da operadora: não atendida', async () => {
    const { controller, report } = makeSut()
    await controller.start(click)

    await controller.cardEvent('hangupButtonClick')

    expect(report).toHaveBeenLastCalledWith(last)
  })
})
