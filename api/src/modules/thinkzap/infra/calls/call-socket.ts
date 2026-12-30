import type { Server } from 'socket.io'
import type {
  CallAgent,
  CallAgentCredentials,
} from '@/modules/thinkzap/application/calls/call-agent-access'
import type { CallPublisher } from '@/modules/thinkzap/application/calls/start-outbound-call'
import { getIo } from '@/shared/infra/socket'
import { createPendingClicks } from './pending-clicks'

const pending = createPendingClicks()

/**
 * Canal próprio: no padrão qualquer conexão entra na sala que pedir (`join`), e o
 * clique leva o telefone do cliente.
 */
export const CALL_NAMESPACE = '/thinkzap-calls'

export const callRoom = (appId: string, bitrixUserId: string) =>
  `${appId}:${bitrixUserId}`

type Authenticate = (
  credentials: CallAgentCredentials,
) => Promise<Pick<CallAgent, 'appId' | 'bitrixUserId'>>

type CallSocket = {
  handshake: { auth: unknown }
  join(room: string): unknown
  data: { room?: string }
}

export function authenticateCallSocket(authenticate: Authenticate) {
  return async (socket: CallSocket, next: (error?: Error) => void) => {
    const { domain, accessToken } = (socket.handshake.auth ?? {}) as Partial<
      Record<keyof CallAgentCredentials, unknown>
    >
    if (typeof domain !== 'string' || typeof accessToken !== 'string') {
      return next(new Error('unauthorized'))
    }

    try {
      const agent = await authenticate({ domain, accessToken })
      socket.data.room = callRoom(agent.appId, agent.bitrixUserId)
      await socket.join(socket.data.room)
      next()
    } catch {
      next(new Error('unauthorized'))
    }
  }
}

export function registerCallNamespace(
  io: Server,
  authenticate: Authenticate,
): void {
  const middleware = authenticateCallSocket(authenticate)
  io.of(CALL_NAMESPACE)
    .use((socket, next) => {
      void middleware(socket, next)
    })
    .on('connection', socket => {
      const room = (socket.data as { room: string }).room
      socket.on('call:received', (ack?: { bitrixCallId?: unknown }) =>
        pending.received(room, ack?.bitrixCallId),
      )
      pending.redeliver(room, (event, click) => socket.emit(event, click))
    })
}

export const socketCallPublisher: CallPublisher = {
  publish(appId, bitrixUserId, event, payload, clickedAt) {
    const room = callRoom(appId, bitrixUserId)
    if (event === 'call:start') {
      pending.remember(room, payload, clickedAt ?? Date.now())
    }
    getIo().of(CALL_NAMESPACE).to(room).emit(event, payload)
  },
}
