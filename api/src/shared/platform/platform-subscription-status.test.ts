import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/infra/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { PlatformApps } from './platform-apps'
import type { PlatformSubscriptionCache } from './platform-cache'
import {
  isPaidSubscription,
  PlatformSubscriptionReader,
} from './platform-subscription-status'
import { PlatformRequestError } from './platform.error'
import type {
  PlatformSubscription,
  PlatformSubscriptionStatus,
} from './platform.types'

const APP = 'crmthink.importsheet'

const subscription = (status: PlatformSubscriptionStatus) =>
  ({ subscriptionId: 1, status }) as PlatformSubscription

function makeReader(apiKey = 'k') {
  const apps = new PlatformApps({
    url: 'https://platform.test',
    jwtIssuer: '',
    managedApps: [],
    apps: [{ appCode: APP, apiKey, webhookSecrets: [] }],
  })
  const cache = {
    get: vi.fn<PlatformSubscriptionCache['get']>().mockResolvedValue(null),
    set: vi.fn<PlatformSubscriptionCache['set']>().mockResolvedValue(undefined),
  }
  return { apps, cache, reader: new PlatformSubscriptionReader(apps, cache) }
}

describe('isPaidSubscription', () => {
  it.each([
    ['active', true],
    ['past_due', true],
    ['trialing', false],
    ['cancelled', false],
    ['trial_expired', false],
  ] as const)('%s -> %s', (status, expected) => {
    expect(isPaidSubscription(subscription(status))).toBe(expected)
  })

  it('sem assinatura -> false', () => {
    expect(isPaidSubscription(null)).toBe(false)
  })
})

describe('PlatformSubscriptionReader', () => {
  let ctx: ReturnType<typeof makeReader>

  beforeEach(() => {
    ctx = makeReader()
  })

  it('usa o cache quando existe, sem chamar o platform', async () => {
    ctx.cache.get.mockResolvedValue({ subscription: subscription('active') })
    const get = vi.spyOn(ctx.apps.client(APP), 'getSubscription')

    await expect(ctx.reader.isSubscriber(APP, 42)).resolves.toBe(true)
    expect(get).not.toHaveBeenCalled()
  })

  it('cache vazio busca no platform e grava, inclusive "sem assinatura"', async () => {
    vi.spyOn(ctx.apps.client(APP), 'getSubscription').mockResolvedValue(null)

    await expect(ctx.reader.isSubscriber(APP, 42)).resolves.toBe(false)
    expect(ctx.cache.set).toHaveBeenCalledWith(APP, 42, null)
  })

  it('erro do platform -> null, sem gravar cache', async () => {
    vi.spyOn(ctx.apps.client(APP), 'getSubscription').mockRejectedValue(
      new PlatformRequestError('network', ''),
    )

    await expect(ctx.reader.isSubscriber(APP, 42)).resolves.toBeNull()
    expect(ctx.cache.set).not.toHaveBeenCalled()
  })

  it('app sem apiKey -> null', async () => {
    const { reader } = makeReader('')

    await expect(reader.isSubscriber(APP, 42)).resolves.toBeNull()
  })

  it('a partir de core_apps: usa o spaId como installationId', async () => {
    ctx.cache.get.mockResolvedValue({ subscription: subscription('past_due') })

    await expect(
      ctx.reader.isInstalledAppSubscriber({ appCodeId: APP, spaId: '42' }),
    ).resolves.toBe(true)
    expect(ctx.cache.get).toHaveBeenCalledWith(APP, 42)
  })

  it('core_apps sem spaId -> null', async () => {
    await expect(
      ctx.reader.isInstalledAppSubscriber({ appCodeId: APP, spaId: null }),
    ).resolves.toBeNull()
  })
})
