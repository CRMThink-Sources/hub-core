import type { CallController, CardCommand } from './call-controller'
import type { CallStatus, StatusMessage } from './call-status'

export type AgentLine = {
  subscriptionItemId: string
  instanceId: string
  name: string
}

export type TabChannel = {
  onmessage: ((event: { data: unknown }) => void) | null
  postMessage(data: unknown): void
}

type TabLocks = {
  request(name: string, run: () => Promise<unknown>): Promise<unknown>
}

type TabMessage =
  | { kind: 'event'; name: string; data?: unknown }
  | { kind: 'command'; command: string; params: Record<string, unknown> }
  | StatusMessage

/** O SDK chama isto a cada (re)conexão, e o token da Z-API vale para uma só. */
export function tokenProvider(
  fetchToken: (lineId: string) => Promise<string>,
  lineId: string,
) {
  return () => fetchToken(lineId)
}

/**
 * Uma conexão por usuário, não por aba: só a aba com o lock conecta, senão a
 * chamada tocaria várias vezes. Como o clique pode cair no cartão de outra aba,
 * os eventos vão para a que conecta e os comandos voltam para todas.
 */
export async function bootCalls(deps: {
  fetchLines: () => Promise<AgentLine[]>
  locks: TabLocks
  /** Um por portal: o mesmo navegador pode ter dois abertos. */
  lockName?: string
  channel: TabChannel
  bindCard: (listener: (name: string, data?: unknown) => void) => void
  /** Executa o comando no cartão desta aba. */
  execute: CardCommand
  /** Carrega o SDK e conecta; só a aba líder chama. */
  lead: (
    lines: AgentLine[],
    card: CardCommand,
    report: (status: CallStatus) => void,
  ) => Promise<Pick<CallController, 'cardEvent'>>
}): Promise<void> {
  const lines = await deps.fetchLines()
  if (lines.length === 0) return

  const { channel, execute } = deps
  let controller: Promise<Pick<CallController, 'cardEvent'>> | null = null

  const handle = (name: string, data?: unknown) => {
    void controller?.then(leader => leader.cardEvent(name, data))
  }

  /** Só a aba líder tem: é ela que responde à aba do cartão. */
  let last: CallStatus | null = null
  const report = (status: CallStatus) => {
    last = status
    channel.postMessage({ kind: 'status', status })
  }

  channel.onmessage = ({ data }) => {
    const message = data as TabMessage
    if (message.kind === 'command') execute(message.command, message.params)
    else if (message.kind === 'event') handle(message.name, message.data)
    else if (message.kind === 'status?' && last) report(last)
  }

  deps.bindCard((name, data) => {
    if (controller) handle(name, data)
    else channel.postMessage({ kind: 'event', name, data })
  })

  const card: CardCommand = (command, params) => {
    execute(command, params)
    channel.postMessage({ kind: 'command', command, params })
  }

  void deps.locks.request(deps.lockName ?? 'thinkzap-calls', () => {
    controller = deps.lead(lines, card, report)
    // Nunca resolve: o lock só solta quando a aba fecha.
    return new Promise(() => {})
  })
}
