import {
  LINE_PREFIX,
  type CallStatus,
  type CallStatusKind,
} from './call-status'

export type CallDirection = 'in' | 'out'

export type CallClient = {
  accept(callId: string): void
  reject(callId: string): void
  mute(muted: boolean): void
  makeCall(number: string): void
  isConnected(): boolean
}

export type OutboundClick = {
  subscriptionItemId: string
  bitrixCallId: string
  phone: string
}

export type CallsApi = {
  incoming(event: {
    subscriptionItemId: string
    zapiCallId: string
    phone: string
  }): Promise<{ callId: string; bitrixCallId: string | null }>
  outgoing(
    event: OutboundClick & { zapiCallId?: string },
  ): Promise<{ callId: string; bitrixCallId?: string }>
  active(callId: string): Promise<unknown>
  end(
    callId: string,
    body: { refused: boolean; dismissed?: boolean },
  ): Promise<{ finished: boolean }>
}

export type CardCommand = (
  command: string,
  params: Record<string, unknown>,
) => void

export type CallTexts = {
  micDenied: string
  callFailed: string
  lineDenied: string
  noConnection: string
  notReady: string
}

const RETRIES = 5
const RETRY_MS = 1000
/** 10 s para a conexão com a Z-API abrir antes de desistir de discar. */
const CONNECT_CHECKS = 40
const CONNECT_CHECK_MS = 250

type Current = {
  lineId: string
  direction: CallDirection
  zapId?: string
  click?: OutboundClick
  /** Id no servidor; `null` quando ele não respondeu. */
  callId: Promise<string | null>
  answered: boolean
  active: boolean
  refused: boolean
}

/**
 * Uma chamada por vez: liga o SDK da Z-API ao cartão nativo do Bitrix e avisa o
 * servidor. O SDK manda os eventos em dobro, por isso cada efeito confere o
 * estado antes.
 */
export function createCallController(deps: {
  api: CallsApi
  card: CardCommand
  client: (lineId: string) => CallClient | undefined
  /** `false` = sem permissão de microfone. */
  mic: () => Promise<boolean>
  texts: CallTexts
  /** Conta a situação da efetuada à aba do cartão. */
  report?: (status: CallStatus) => void
  wait?: (ms: number) => Promise<unknown>
}) {
  const { api, card, client, mic, texts } = deps
  const wait =
    deps.wait ?? (ms => new Promise(resolve => setTimeout(resolve, ms)))
  let current: Current | null = null
  /** A dispensada segue tocando na operadora, que pode anunciá-la de novo. */
  const ignored = new Set<string>()

  const report = (bitrixCallId: string | undefined, kind: CallStatusKind) => {
    if (bitrixCallId) deps.report?.({ bitrixCallId, kind })
  }

  const reportEnd = (call: Current) =>
    report(call.click?.bitrixCallId, call.active ? 'ended' : 'notAnswered')

  const uiState = (value: string) =>
    card('CallCardSetUiState', { uiState: value })
  const title = (value: string) =>
    card('CallCardSetCardTitle', { title: value })

  const isCurrent = (lineId: string, zapId: string) =>
    current?.lineId === lineId && current.zapId === zapId

  async function finish(call: Current, extra?: { dismissed: true }) {
    const callId = await call.callId
    if (!callId) return

    for (let attempt = 0; attempt < RETRIES; attempt++) {
      const { finished } = await api.end(callId, {
        refused: call.refused,
        ...extra,
      })
      if (finished) return
      await wait(RETRY_MS)
    }
  }

  /** Mantém o cartão aberto com o motivo, em vez de voltar a `idle`. */
  async function fail(
    call: Current,
    reason: 'noConnection' | 'micDenied' | 'callFailed' | 'notReady',
  ) {
    current = null
    uiState('error')
    title(texts[reason])
    report(call.click?.bitrixCallId, reason)
    await finish(call)
  }

  async function registerIncoming(
    event: Parameters<CallsApi['incoming']>[0],
  ): Promise<string | null> {
    try {
      let result = await api.incoming(event)
      for (let i = 0; !result.bitrixCallId && i < RETRIES; i++) {
        await wait(RETRY_MS)
        result = await api.incoming(event)
      }
      return result.callId
    } catch {
      return null
    }
  }

  async function hangUp() {
    const call = current
    if (!call) return
    if (call.zapId) {
      client(call.lineId)?.reject(call.zapId)
      return
    }
    // Ainda discando: o `outgoing` derruba quando o id chegar.
    current = null
    uiState('idle')
    reportEnd(call)
    await finish(call)
  }

  return {
    async incoming(lineId: string, info: { callId: string; from: string }) {
      if (current || ignored.has(info.callId)) return
      const call: Current = {
        lineId,
        direction: 'in',
        zapId: info.callId,
        callId: registerIncoming({
          subscriptionItemId: lineId,
          zapiCallId: info.callId,
          phone: info.from,
        }),
        answered: false,
        active: false,
        refused: false,
      }
      current = call
      await call.callId
    },

    async start(click: OutboundClick) {
      if (current) return
      const call: Current = {
        lineId: click.subscriptionItemId,
        direction: 'out',
        click,
        callId: api.outgoing(click).then(
          result => result.callId,
          () => null,
        ),
        answered: true,
        active: false,
        refused: false,
      }
      current = call
      // Não depende do `initialized`, que pode vir sem a linha ou antes de a
      // página carregar, deixando o cartão só com "Fechar".
      uiState('connectingOutgoing')
      report(click.bitrixCallId, 'dialing')

      const line = client(call.lineId)
      if (!line) return fail(call, 'callFailed')
      if (!(await mic())) return fail(call, 'micDenied')
      // O SDK descarta sem erro o que sai antes de a conexão abrir: o clique
      // logo após a página carregar não discava.
      for (let i = 1; i < CONNECT_CHECKS && !line.isConnected(); i++) {
        await wait(CONNECT_CHECK_MS)
      }
      // Desligaram enquanto esperava.
      if (current !== call) return
      if (!line.isConnected()) return fail(call, 'noConnection')
      line.makeCall(click.phone.replace(/\D/g, ''))
    },

    /**
     * Clique entregue tarde demais: não disca, mas avisa e finaliza o registro
     * que o Bitrix abriu.
     */
    async expired(click: OutboundClick) {
      if (current) return
      await fail(
        {
          lineId: click.subscriptionItemId,
          direction: 'out',
          click,
          callId: api.outgoing(click).then(
            result => result.callId,
            () => null,
          ),
          answered: true,
          active: false,
          refused: false,
        },
        'notReady',
      )
    },

    async outgoing(lineId: string, info: { callId: string }) {
      const call = current
      // Desligaram enquanto discava.
      if (!call || call.lineId !== lineId) {
        client(lineId)?.reject(info.callId)
        return
      }
      if (call.zapId || !call.click) return
      call.zapId = info.callId
      await api.outgoing({ ...call.click, zapiCallId: info.callId })
    },

    denied(bitrixCallId: string) {
      uiState('error')
      title(texts.lineDenied)
      report(bitrixCallId, 'lineDenied')
    },

    async state(lineId: string, zapId: string, state: string) {
      if (state !== 'active' || !isCurrent(lineId, zapId)) return
      const call = current!
      if (call.active) return
      call.active = true
      uiState('connected')
      report(call.click?.bitrixCallId, 'ongoing')
      const callId = await call.callId
      if (callId) await api.active(callId)
    },

    async terminated(lineId: string, zapId: string) {
      if (!isCurrent(lineId, zapId)) return
      const call = current!
      current = null
      uiState('idle')
      reportEnd(call)
      await finish(call)
    },

    /**
     * Recusar uma chamada tocando não a encerra: a operadora só a dispensa nesta
     * conexão e nunca manda o `terminated`. Sem tratar, o cartão fica aberto e a
     * página ignora as próximas ligações.
     */
    async dismissed(lineId: string, zapId: string) {
      // Dispensa que não partiu do "Ignorar" daqui não fecha o cartão.
      if (!isCurrent(lineId, zapId) || !current!.refused) return
      const call = current!
      current = null
      ignored.add(zapId)
      card('CallCardClose', {})
      await finish(call, { dismissed: true })
    },

    /** Outro atendente pegou a chamada: some daqui sem encerrar o registro. */
    claimed(lineId: string, zapId: string) {
      if (!isCurrent(lineId, zapId) || current!.answered) return
      current = null
      card('CallCardClose', {})
    },

    async makeError(lineId: string) {
      if (current?.lineId !== lineId) return
      await fail(current, 'callFailed')
    },

    async cardEvent(name: string, data?: unknown) {
      if (name === 'initialized') {
        const info = data as
          | { CALL_DIRECTION?: string; LINE_NUMBER?: string }
          | undefined
        // A página vê o cartão de qualquer telefonia do portal; o de outra fica
        // como o Bitrix abriu.
        if (!info?.LINE_NUMBER?.startsWith(LINE_PREFIX)) return
        // Sem isto a recebida abre como se já estivesse atendida. Na efetuada a
        // discagem sai sozinha, e `outgoing` pediria um clique em "Ligar".
        uiState(
          info.CALL_DIRECTION === 'outgoing'
            ? 'connectingOutgoing'
            : 'incoming',
        )
        return
      }
      // O Bitrix só avisa o clique; quem fecha o cartão é a página.
      if (name === 'closeButtonClick') card('CallCardClose', {})

      const call = current
      if (!call?.lineId) return

      // Fechar uma recebida que ainda toca vale como "Ignorar".
      const ignoring =
        name === 'skipButtonClick' ||
        (name === 'closeButtonClick' &&
          call.direction === 'in' &&
          !call.answered)

      if (name === 'answerButtonClick') {
        if (call.direction !== 'in' || !call.zapId) return
        if (!(await mic())) return title(texts.micDenied)
        call.answered = true
        client(call.lineId)?.accept(call.zapId)
      } else if (ignoring) {
        call.refused = true
        await hangUp()
      } else if (name === 'hangupButtonClick' || name === 'closeButtonClick') {
        await hangUp()
      } else if (name === 'muteButtonClick') {
        client(call.lineId)?.mute(Boolean(data))
      }
    },
  }
}

export type CallController = ReturnType<typeof createCallController>
