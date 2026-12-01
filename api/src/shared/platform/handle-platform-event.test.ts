import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/infra/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import {
  eventDedupeKey,
  handlePlatformEvent,
  type HandlePlatformEventDeps,
} from './handle-platform-event'
import type { PlatformCacheStore } from './platform-cache'
import { PlatformError } from './platform.error'
import type { PlatformEvent, PlatformInstallation } from './platform.types'

const APP = 'crmthink.importsheet'

function memoryStore(): PlatformCacheStore & { keys: Map<string, string> } {
  const keys = new Map<string, string>()
  return {
    keys,
    get: key => Promise.resolve(keys.get(key) ?? null),
    set: (key, value) => {
      keys.set(key, value)
      return Promise.resolve()
    },
    setIfAbsent: (key, value) => {
      if (keys.has(key)) return Promise.resolve(false)
      keys.set(key, value)
      return Promise.resolve(true)
    },
    del: key => {
      keys.delete(key)
      return Promise.resolve()
    },
  }
}

const event = (overrides: Partial<PlatformEvent> = {}): PlatformEvent => ({
  eventId: 'ev-1',
  type: 'subscription.activated',
  appCode: APP,
  installationId: 42,
  memberId: 'm1',
  occurredAt: '2026-11-26T12:00:00Z',
  subscription: null,
  data: {},
  ...overrides,
})

const installation = (
  status: PlatformInstallation['status'],
): PlatformInstallation => ({
  installationId: 42,
  appCode: APP,
  memberId: 'm1',
  domain: 'x',
  status,
  applicationToken: null,
})

type Deps = HandlePlatformEventDeps

function makeDeps() {
  const store = memoryStore()
  const deps = {
    appCode: APP,
    platformAppCode: APP,
    store,
    platform: {
      getInstallation: vi.fn<Deps['platform']['getInstallation']>(),
      forgetToken: vi.fn<Deps['platform']['forgetToken']>(),
    },
    subscriptions: {
      invalidate: vi
        .fn<Deps['subscriptions']['invalidate']>()
        .mockResolvedValue(undefined),
    },
    deactivateInstallation: vi
      .fn<Deps['deactivateInstallation']>()
      .mockResolvedValue(1),
  }
  return deps
}

describe('handlePlatformEvent', () => {
  let deps: ReturnType<typeof makeDeps>

  beforeEach(() => {
    deps = makeDeps()
  })

  it('subscription.* invalida o cache de assinatura', async () => {
    await expect(handlePlatformEvent(deps, event())).resolves.toBe('processed')

    expect(deps.subscriptions.invalidate).toHaveBeenCalledWith(APP, 42)
  })

  it('evento repetido é descartado', async () => {
    await handlePlatformEvent(deps, event())

    await expect(handlePlatformEvent(deps, event())).resolves.toBe('duplicate')
    expect(deps.subscriptions.invalidate).toHaveBeenCalledTimes(1)
  })

  it('evento de outro app é ignorado sem marcar dedupe', async () => {
    await expect(
      handlePlatformEvent(deps, event({ appCode: 'crmthink.clicksign2' })),
    ).resolves.toBe('ignored')
    expect(deps.store.keys.size).toBe(0)
  })

  it('aceita o code do platform e usa o id do hub-core nas chaves', async () => {
    const custom = { ...deps, platformAppCode: 'gustavo.importsheet' }

    await expect(
      handlePlatformEvent(custom, event({ appCode: 'gustavo.importsheet' })),
    ).resolves.toBe('processed')
    expect(deps.subscriptions.invalidate).toHaveBeenCalledWith(APP, 42)
    expect(deps.store.keys.has(eventDedupeKey(APP, 'ev-1'))).toBe(true)
  })

  it('tipo desconhecido é ignorado', async () => {
    await expect(
      handlePlatformEvent(deps, event({ type: 'purchase.paid' })),
    ).resolves.toBe('ignored')
  })

  it('installation.removed confirmado desativa a instalação e esquece o token', async () => {
    deps.platform.getInstallation.mockResolvedValue(installation('UNINSTALLED'))

    await expect(
      handlePlatformEvent(deps, event({ type: 'installation.removed' })),
    ).resolves.toBe('processed')
    expect(deps.deactivateInstallation).toHaveBeenCalledWith(APP, 42)
    expect(deps.platform.forgetToken).toHaveBeenCalledWith(42)
  })

  it.each([404, 410])(
    'installation.removed com %i no platform também desativa',
    async status => {
      deps.platform.getInstallation.mockRejectedValue(
        new PlatformError(status, 'X', ''),
      )

      await handlePlatformEvent(deps, event({ type: 'installation.removed' }))

      expect(deps.deactivateInstallation).toHaveBeenCalled()
    },
  )

  it('installation.removed atrasado (já reinstalado) não desativa', async () => {
    deps.platform.getInstallation.mockResolvedValue(installation('ACTIVE'))

    await expect(
      handlePlatformEvent(deps, event({ type: 'installation.removed' })),
    ).resolves.toBe('ignored')
    expect(deps.deactivateInstallation).not.toHaveBeenCalled()
  })

  it('falha solta a marca de dedupe para o reenvio processar', async () => {
    deps.platform.getInstallation.mockRejectedValue(
      new PlatformError(503, 'X', ''),
    )

    await expect(
      handlePlatformEvent(deps, event({ type: 'installation.removed' })),
    ).rejects.toBeInstanceOf(PlatformError)
    expect(deps.store.keys.has(eventDedupeKey(APP, 'ev-1'))).toBe(false)
  })
})
