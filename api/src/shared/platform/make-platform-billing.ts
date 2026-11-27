import type { Router } from 'express'
import { env } from '@/config/env'
import { redisConnection } from '@/queue/redis-connection'
import { getPlatformApps } from './platform-apps'
import {
  PlatformSubscriptionCache,
  redisPlatformCacheStore,
} from './platform-cache'
import { makePlatformBillingRouter } from './platform-billing.router'
import { PlatformSubscriptionReader } from './platform-subscription-status'

let reader: PlatformSubscriptionReader | null = null

/** Leitor de assinatura compartilhado, para a regra de cada app usar. */
export function getPlatformSubscriptionReader(): PlatformSubscriptionReader {
  reader ??= new PlatformSubscriptionReader(
    getPlatformApps(),
    new PlatformSubscriptionCache(redisPlatformCacheStore(redisConnection)),
  )
  return reader
}

export function makePlatformBilling(appCode: string): Router {
  return makePlatformBillingRouter({
    appCode,
    apps: getPlatformApps(),
    subscriptions: getPlatformSubscriptionReader(),
    stripePublishableKey: env.platform.stripePublishableKey,
  })
}
