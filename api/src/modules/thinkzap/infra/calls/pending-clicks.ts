/** Depois disso o atendente já desistiu, e discar sozinho ligaria para o cliente. */
const REDELIVER_MS = 15_000
/** Cartão de um clique mais velho que isto já não está na tela. */
const FORGET_MS = 120_000

type Pending = { click: Record<string, string>; clickedAt: number }

/**
 * Cliques que nenhuma página confirmou. O `call:start` sai uma vez só, e quem
 * clica logo que a tela carrega ainda não conectou: sem isto o clique se perdia.
 *
 * Em memória: a api roda em um processo só, e o que se guarda vale segundos.
 */
export function createPendingClicks(now: () => number = Date.now) {
  /** Um por sala: o atendente faz uma ligação por vez. */
  const rooms = new Map<string, Pending>()

  return {
    remember(room: string, click: Record<string, string>, clickedAt: number) {
      for (const [other, pending] of rooms) {
        if (now() - pending.clickedAt > FORGET_MS) rooms.delete(other)
      }
      rooms.set(room, { click, clickedAt })
    },

    received(room: string, bitrixCallId: unknown) {
      if (rooms.get(room)?.click.bitrixCallId === bitrixCallId) {
        rooms.delete(room)
      }
    },

    /** Chamada quando uma página da sala conecta. */
    redeliver(
      room: string,
      emit: (
        event: 'call:start' | 'call:expired',
        click: Record<string, string>,
      ) => void,
    ) {
      const pending = rooms.get(room)
      if (!pending) return

      const age = now() - pending.clickedAt
      if (age <= REDELIVER_MS) return emit('call:start', pending.click)

      rooms.delete(room)
      if (age <= FORGET_MS) emit('call:expired', pending.click)
    },
  }
}
