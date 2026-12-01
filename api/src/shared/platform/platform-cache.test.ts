import { describe, expect, it, vi } from 'vitest'
import {
  PlatformSubscriptionCache,
  type PlatformCacheStore,
} from './platform-cache'
import type { PlatformSubscription } from './platform.types'

function makeStore() {
  const keys = new Map<string, string>()
  const store = {
    get: vi.fn<PlatformCacheStore['get']>(key =>
      Promise.resolve(keys.get(key) ?? null),
    ),
    set: vi.fn<PlatformCacheStore['set']>((key, value) => {
      keys.set(key, value)
      return Promise.resolve()
    }),
    setIfAbsent: vi.fn<PlatformCacheStore['setIfAbsent']>(),
    del: vi.fn<PlatformCacheStore['del']>(key => {
      keys.delete(key)
      return Promise.resolve()
    }),
  }
  return { store, keys }
}

const subscription = {
  subscriptionId: 1,
  status: 'active',
} as PlatformSubscription

describe('PlatformSubscriptionCache', () => {
  it('guarda e lê a assinatura por app e instalação, com TTL de 5 min', async () => {
    const { store } = makeStore()
    const cache = new PlatformSubscriptionCache(store)

    await cache.set('crmthink.importsheet', 42, subscription)

    expect(store.set).toHaveBeenCalledWith(
      'platform:subscription:crmthink.importsheet:42',
      expect.any(String),
      300_000,
    )
    await expect(cache.get('crmthink.importsheet', 42)).resolves.toEqual({
      subscription,
    })
    await expect(cache.get('crmthink.clicksign2', 42)).resolves.toBeNull()
  })

  it('guarda "sem assinatura" como null, diferente de cache vazio', async () => {
    const cache = new PlatformSubscriptionCache(makeStore().store)

    await cache.set('crmthink.importsheet', 42, null)

    await expect(cache.get('crmthink.importsheet', 42)).resolves.toEqual({
      subscription: null,
    })
  })

  it('invalidate remove a entrada', async () => {
    const { store, keys } = makeStore()
    const cache = new PlatformSubscriptionCache(store)
    await cache.set('crmthink.importsheet', 42, subscription)

    await cache.invalidate('crmthink.importsheet', 42)

    expect(keys.size).toBe(0)
  })

  it('valor corrompido conta como cache vazio', async () => {
    const { store, keys } = makeStore()
    keys.set('platform:subscription:crmthink.importsheet:42', '{quebrado')

    await expect(
      new PlatformSubscriptionCache(store).get('crmthink.importsheet', 42),
    ).resolves.toBeNull()
  })
})
