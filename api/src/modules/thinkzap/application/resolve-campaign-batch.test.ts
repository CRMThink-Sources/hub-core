import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/infra/logger', () => ({
  apiLogger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))

import { apiLogger } from '@/shared/infra/logger'
import {
  campaignBatchKey,
  resolveCampaignBatch,
  type CampaignBatchStore,
  type LatestCampaignBatchReader,
} from './resolve-campaign-batch'

const NOW = new Date('2026-11-30T12:00:00.000Z')
const WINDOW = 30

/** Redis de mentira com a mesma semântica do script: devolve o existente ou grava. */
function fakeStore() {
  const data = new Map<string, { id: string; ttl: number }>()
  const store: CampaignBatchStore = {
    claim: vi.fn((key: string, candidate: string, ttl: number) => {
      const current = data.get(key)
      if (current) {
        current.ttl = ttl
        return Promise.resolve(current.id)
      }
      data.set(key, { id: candidate, ttl })
      return Promise.resolve(candidate)
    }),
  }
  return { store, data }
}

function makeDeps(overrides: {
  store?: CampaignBatchStore
  latest?: LatestCampaignBatchReader
}) {
  let n = 0
  const latest =
    overrides.latest ??
    vi.fn<LatestCampaignBatchReader>().mockResolvedValue(null)
  return {
    store: overrides.store ?? fakeStore().store,
    latest,
    windowMinutes: WINDOW,
    newId: () => `batch-${++n}`,
    now: () => NOW,
  }
}

const input = { domainId: 'domain-1', senderCode: 'thinkzap_sms.4821' }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('resolveCampaignBatch', () => {
  it('o primeiro disparo abre um lote e grava a janela em segundos', async () => {
    const { store, data } = fakeStore()

    const id = await resolveCampaignBatch(input, makeDeps({ store }))

    expect(id).toBe('batch-1')
    expect(data.get(campaignBatchKey('domain-1', 'thinkzap_sms.4821'))).toEqual(
      { id: 'batch-1', ttl: WINDOW * 60 },
    )
  })

  it('disparos dentro da janela reutilizam o mesmo lote', async () => {
    const deps = makeDeps({})

    const first = await resolveCampaignBatch(input, deps)
    const second = await resolveCampaignBatch(input, deps)
    const third = await resolveCampaignBatch(input, deps)

    expect(second).toBe(first)
    expect(third).toBe(first)
  })

  it('depois da janela (chave expirada) o próximo disparo abre outro lote', async () => {
    const { store, data } = fakeStore()
    const deps = makeDeps({ store })

    const first = await resolveCampaignBatch(input, deps)
    data.clear() // o Redis expirou a chave

    const second = await resolveCampaignBatch(input, deps)

    expect(second).not.toBe(first)
  })

  it('provedores e instalações diferentes não misturam destinatários', async () => {
    const deps = makeDeps({})

    const a = await resolveCampaignBatch(input, deps)
    const otherTemplate = await resolveCampaignBatch(
      { ...input, senderCode: 'thinkzap_sms.4821.boas_vindas.pt_BR' },
      deps,
    )
    const otherDomain = await resolveCampaignBatch(
      { ...input, domainId: 'domain-2' },
      deps,
    )

    expect(new Set([a, otherTemplate, otherDomain]).size).toBe(3)
  })

  it('chamadas concorrentes recebem o mesmo lote', async () => {
    const deps = makeDeps({})

    const ids = await Promise.all(
      Array.from({ length: 50 }, () => resolveCampaignBatch(input, deps)),
    )

    expect(new Set(ids).size).toBe(1)
  })

  describe('Redis fora', () => {
    const failingStore: CampaignBatchStore = {
      claim: vi.fn().mockRejectedValue(new Error('redis fora')),
    }

    it('reutiliza o lote do disparo mais recente quando está dentro da janela', async () => {
      const latest = vi.fn<LatestCampaignBatchReader>().mockResolvedValue({
        campaignBatchId: 'batch-db',
        createdAt: new Date(NOW.getTime() - 10 * 60_000),
      })

      const id = await resolveCampaignBatch(
        input,
        makeDeps({ store: failingStore, latest }),
      )

      expect(id).toBe('batch-db')
      expect(latest).toHaveBeenCalledWith('domain-1', 'thinkzap_sms.4821')
      expect(apiLogger.warn).toHaveBeenCalledTimes(1)
    })

    it('abre lote novo quando o disparo mais recente passou da janela', async () => {
      const latest = vi.fn<LatestCampaignBatchReader>().mockResolvedValue({
        campaignBatchId: 'batch-old',
        createdAt: new Date(NOW.getTime() - (WINDOW + 1) * 60_000),
      })

      const id = await resolveCampaignBatch(
        input,
        makeDeps({ store: failingStore, latest }),
      )

      expect(id).toBe('batch-1')
    })

    it('abre lote novo quando não há disparo anterior', async () => {
      const id = await resolveCampaignBatch(
        input,
        makeDeps({ store: failingStore }),
      )

      expect(id).toBe('batch-1')
    })

    it('Redis e banco fora ainda devolvem um lote novo, sem lançar, e logam sem dado pessoal', async () => {
      const latest = vi
        .fn<LatestCampaignBatchReader>()
        .mockRejectedValue(new Error('banco fora'))

      const id = await resolveCampaignBatch(
        input,
        makeDeps({ store: failingStore, latest }),
      )

      expect(id).toBe('batch-1')
      expect(apiLogger.warn).toHaveBeenCalledTimes(2)
      const logged = JSON.stringify(vi.mocked(apiLogger.warn).mock.calls)
      expect(logged).not.toContain('5511')
    })
  })
})
