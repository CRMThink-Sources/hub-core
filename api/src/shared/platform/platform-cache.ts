import type Redis from 'ioredis'
import type { PlatformSubscription } from './platform.types'

export interface PlatformCacheStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string, ttlMs: number): Promise<void>
  /** Grava só se a chave não existir; `false` = já existia. */
  setIfAbsent(key: string, value: string, ttlMs: number): Promise<boolean>
  del(key: string): Promise<void>
}

export function redisPlatformCacheStore(redis: Redis): PlatformCacheStore {
  return {
    get: key => redis.get(key),
    set: async (key, value, ttlMs) => {
      await redis.set(key, value, 'PX', ttlMs)
    },
    setIfAbsent: async (key, value, ttlMs) =>
      (await redis.set(key, value, 'PX', ttlMs, 'NX')) === 'OK',
    del: async key => {
      await redis.del(key)
    },
  }
}

const SUBSCRIPTION_TTL_MS = 5 * 60_000

type CachedSubscription = { subscription: PlatformSubscription | null }

/**
 * Assinatura atual por instalação, para não perguntar ao platform a cada
 * request. Os eventos `subscription.*` invalidam; o TTL cobre evento perdido.
 */
export class PlatformSubscriptionCache {
  constructor(private readonly store: PlatformCacheStore) {}

  static key(appCode: string, installationId: number): string {
    return `platform:subscription:${appCode}:${installationId}`
  }

  async get(
    appCode: string,
    installationId: number,
  ): Promise<CachedSubscription | null> {
    const raw = await this.store.get(
      PlatformSubscriptionCache.key(appCode, installationId),
    )
    if (raw === null) return null
    try {
      return JSON.parse(raw) as CachedSubscription
    } catch {
      return null
    }
  }

  async set(
    appCode: string,
    installationId: number,
    subscription: PlatformSubscription | null,
  ): Promise<void> {
    await this.store.set(
      PlatformSubscriptionCache.key(appCode, installationId),
      JSON.stringify({ subscription } satisfies CachedSubscription),
      SUBSCRIPTION_TTL_MS,
    )
  }

  async invalidate(appCode: string, installationId: number): Promise<void> {
    await this.store.del(PlatformSubscriptionCache.key(appCode, installationId))
  }
}
