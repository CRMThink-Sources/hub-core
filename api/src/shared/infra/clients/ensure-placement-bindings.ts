import { logger } from '@/shared/infra/logger'
import type { BitrixMethodCaller } from './call-bitrix-idempotent'

export type PlacementBindParams = Record<string, unknown> & {
  PLACEMENT: string
  HANDLER: string
}

/** `placement.get` responde ora em maiúsculas, ora em minúsculas. */
type PlacementEntry = {
  placement?: string
  handler?: string
  PLACEMENT?: string
  HANDLER?: string
  title?: string
  TITLE?: string
}

export type NormalizedPlacement = {
  placement: string
  handler: string
  /** `null` quando o portal não devolve o título — aí não há o que comparar. */
  title: string | null
}

export type EnsurePlacementOptions = {
  /**
   * Re-registra aba nossa com o mesmo handler e outro título. Opt-in: o bind não
   * atualiza título, e trocar exige unbind + bind — a aba some por um instante.
   */
  syncTitle?: boolean
}

/** URLs exatas, ou um teste — lista de URLs não reconhece handler de host antigo. */
export type OwnedHandlers = string[] | ((handler: string) => boolean)

function toOwnershipTest(owned: OwnedHandlers): (handler: string) => boolean {
  if (typeof owned === 'function') return owned

  const set = new Set(owned.filter(Boolean))
  return handler => set.has(handler)
}

/**
 * Reconcilia placements com o estado atual do portal, pelo mesmo motivo dos
 * eventos: `placement.bind` erra quando o par (placement, handler) já existe, e
 * quando o handler muda ele **adiciona** em vez de substituir — o portal fica
 * com duas abas iguais apontando para URLs diferentes.
 *
 * Só desliga handlers que este app conhece (os passados em `ownedHandlers`):
 * um placement do mesmo tipo registrado por outro app não é nosso para remover.
 */
export async function ensurePlacementBindings(
  client: BitrixMethodCaller,
  bindings: PlacementBindParams[],
  ownedHandlers: OwnedHandlers,
  { syncTitle = false }: EnsurePlacementOptions = {},
): Promise<void> {
  const installed = await listPlacementBindings(client)
  const isOwned = toOwnershipTest(ownedHandlers)

  for (const binding of bindings) {
    const current = installed.filter(
      entry => entry.placement === binding.PLACEMENT,
    )

    const same = current.find(entry => entry.handler === binding.HANDLER)

    if (same) {
      const title = typeof binding.TITLE === 'string' ? binding.TITLE : null
      const retitle =
        syncTitle &&
        title !== null &&
        same.title !== null &&
        same.title !== title &&
        isOwned(same.handler)

      if (!retitle) {
        logger.info(
          { placement: binding.PLACEMENT },
          'placement already bound, nothing to update',
        )
        continue
      }

      logger.info(
        { placement: binding.PLACEMENT, from: same.title, to: title },
        'rebinding placement to new title',
      )
      await client.callMethod('placement.unbind', {
        PLACEMENT: binding.PLACEMENT,
        HANDLER: same.handler,
      })
      await client.callMethod('placement.bind', binding)
      continue
    }

    for (const stale of current) {
      if (!isOwned(stale.handler)) continue

      logger.info(
        {
          placement: binding.PLACEMENT,
          from: stale.handler,
          to: binding.HANDLER,
        },
        'rebinding placement to new handler',
      )

      await client.callMethod('placement.unbind', {
        PLACEMENT: binding.PLACEMENT,
        HANDLER: stale.handler,
      })
    }

    await client.callMethod('placement.bind', binding)
  }
}

/** Normaliza a caixa das chaves. Exportada: a tela de setup lê pelo mesmo caminho. */
export async function listPlacementBindings(
  client: BitrixMethodCaller,
): Promise<NormalizedPlacement[]> {
  const res = (await client.callMethod('placement.get', {})) as
    | PlacementEntry[]
    | { result?: PlacementEntry[] }

  const list = Array.isArray(res) ? res : (res?.result ?? [])

  return list.map(entry => ({
    placement: entry.placement ?? entry.PLACEMENT ?? '',
    handler: entry.handler ?? entry.HANDLER ?? '',
    title: entry.title ?? entry.TITLE ?? null,
  }))
}
