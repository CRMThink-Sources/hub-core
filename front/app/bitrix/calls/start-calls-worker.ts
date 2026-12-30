import { localeFromBitrixLang } from '@/bitrix/bitrix-locale'
import type { BX24Auth } from '@/bitrix/types'
import en from '@/messages/en/thinkzap/calls.json'
import es from '@/messages/es/thinkzap/calls.json'
import pt from '@/messages/pt/thinkzap/calls.json'
import { envConfig } from '@/shared/infra/env-config'
import {
  bootCalls,
  tokenProvider,
  type AgentLine,
  type TabChannel,
} from '@/shared/thinkzap-calls/boot'
import {
  createCallController,
  type CallClient,
  type CallController,
  type CallsApi,
  type CardCommand,
  type OutboundClick,
} from '@/shared/thinkzap-calls/call-controller'
import {
  callsChannelName,
  type CallStatus,
} from '@/shared/thinkzap-calls/call-status'

const TEXTS = { pt, en, es }
const CARD_EVENTS = [
  'initialized',
  'answerButtonClick',
  'skipButtonClick',
  'hangupButtonClick',
  'muteButtonClick',
  'closeButtonClick',
]
const SOCKET_RETRY_MS = 10_000

/** `getAuth` devolve `false` com o token vencido; a página vive horas aberta. */
function bitrixAuth(): Promise<BX24Auth> {
  const BX24 = window.BX24!
  const auth = BX24.getAuth?.()
  if (auth) return Promise.resolve(auth)
  return new Promise(resolve => BX24.refreshAuth!(resolve))
}

async function credentials() {
  const auth = await bitrixAuth()
  return { domain: auth.domain, accessToken: auth.access_token }
}

async function post<T>(path: string, body: object = {}): Promise<T> {
  const base = envConfig.apiUrl || '/api'
  const response = await fetch(`${base}/thinkzap-calls${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, ...(await credentials()) }),
  })
  if (!response.ok) throw new Error(`thinkzap-calls ${response.status}`)
  const data = (await response.json()) as { result: T }
  return data.result
}

const api: CallsApi = {
  incoming: event => post('/calls/incoming', event),
  outgoing: event => post('/calls/outgoing', event),
  active: callId => post(`/calls/${callId}/active`),
  end: (callId, body) => post(`/calls/${callId}/end`, body),
}

const fetchToken = async (lineId: string) =>
  (await post<{ token: string }>(`/lines/${lineId}/token`)).token

async function hasMicrophone() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach(track => track.stop())
    return true
  } catch {
    return false
  }
}

/** Só a aba líder chega aqui: é o que mantém o SDK fora das demais telas. */
async function lead(
  lines: AgentLine[],
  card: CardCommand,
  report: (status: CallStatus) => void,
): Promise<CallController> {
  const [{ init }, { io }] = await Promise.all([
    import('@z-api/call'),
    import('socket.io-client'),
  ])
  const clients = new Map<string, CallClient>()
  const locale = (localeFromBitrixLang(window.BX24?.getLang?.()) ??
    'pt') as keyof typeof TEXTS
  const controller = createCallController({
    api,
    card,
    client: lineId => clients.get(lineId),
    mic: hasMicrophone,
    texts: TEXTS[locale],
    report,
  })

  for (const { subscriptionItemId: lineId, instanceId } of lines) {
    const client = init({
      instanceId,
      autoWidget: false,
      getToken: tokenProvider(fetchToken, lineId),
    })
    client.on('call:incoming', call => void controller.incoming(lineId, call))
    client.on('call:outgoing', call => void controller.outgoing(lineId, call))
    client.on(
      'call:state',
      (callId, state) => void controller.state(lineId, callId, state),
    )
    client.on(
      'call:terminated',
      callId => void controller.terminated(lineId, callId),
    )
    client.on('call:claimed', callId => controller.claimed(lineId, callId))
    client.on(
      'call:dismissed',
      callId => void controller.dismissed(lineId, callId),
    )
    client.on('call:make:error', () => void controller.makeError(lineId))
    clients.set(lineId, client)
  }

  const origin = new URL(envConfig.apiUrl || '/', window.location.origin).origin
  const socket = io(`${origin}/thinkzap-calls`, {
    path: '/api/socket.io',
    auth: done => void credentials().then(done),
  })
  // Sem a confirmação o servidor reentrega o clique a quem conectar.
  const received = ({ bitrixCallId }: OutboundClick) =>
    socket.emit('call:received', { bitrixCallId })
  socket.on('call:start', (click: OutboundClick) => {
    received(click)
    void controller.start(click)
  })
  socket.on('call:expired', (click: OutboundClick) => {
    received(click)
    void controller.expired(click)
  })
  socket.on('call:denied', ({ bitrixCallId }: { bitrixCallId: string }) =>
    controller.denied(bitrixCallId),
  )
  // Recusa do servidor (token vencido) não entra na reconexão automática.
  socket.on('connect_error', () => {
    if (!socket.active) setTimeout(() => socket.connect(), SOCKET_RETRY_MS)
  })

  return controller
}

export async function startCallsWorker(): Promise<void> {
  const { domain } = await credentials()
  const scope = callsChannelName(domain)
  const broadcast = new BroadcastChannel(scope)

  await bootCalls({
    fetchLines: async () =>
      (await post<{ lines: AgentLine[] }>('/lines')).lines,
    lockName: scope,
    locks: navigator.locks,
    channel: broadcast as unknown as TabChannel,
    bindCard: listener => {
      for (const name of CARD_EVENTS) {
        window.BX24!.placement!.bindEvent(`BackgroundCallCard::${name}`, data =>
          listener(name, data),
        )
      }
    },
    execute: (command, params) => window.BX24!.placement!.call(command, params),
    lead,
  })
}
