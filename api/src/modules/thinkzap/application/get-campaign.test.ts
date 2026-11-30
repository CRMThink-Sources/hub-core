import { describe, expect, it, vi } from 'vitest'

import { GetCampaign } from '@/modules/thinkzap/application/get-campaign'
import { CampaignNotFoundError } from '@/modules/thinkzap/domain/errors/campaign-not-found.error'
import type { CampaignReader } from '@/modules/thinkzap/domain/ports/campaign-reader.port'
import type { InstallationLocaleRepository } from '@/modules/thinkzap/domain/ports/installation-locale.port'
import type { SendLineCatalog } from '@/modules/thinkzap/domain/ports/send-list-lookups.port'
import type {
  CampaignBatchSummary,
  CampaignCounts,
  CampaignFailureReason,
} from '@/modules/thinkzap/infra/persistence/repositories/prisma-campaign.repository'

const identity = { domainId: 'domain-1', appCode: 'crmthink.thinkzap' }

const counts = (overrides: Partial<CampaignCounts> = {}): CampaignCounts => ({
  total: 100,
  waiting: 0,
  sent: 60,
  delivered: 0,
  read: 0,
  failed: 40,
  unknown: 0,
  ...overrides,
})

const batch = (
  overrides: Partial<CampaignBatchSummary> = {},
): CampaignBatchSummary => ({
  batchId: 'batch-1',
  startedAt: new Date('2026-11-30T10:00:00.000Z'),
  lastAt: new Date('2026-11-30T10:20:00.000Z'),
  smsSenderCode: 'thinkzap_sms.4821.promo.pt_BR',
  subscriptionItemId: '4821',
  counts: counts(),
  ...overrides,
})

function build(
  options: {
    found?: CampaignBatchSummary | null
    reasons?: CampaignFailureReason[]
    locale?: 'pt' | 'en' | 'es'
    catalog?: { id: string; name: string }[] | Error
  } = {},
) {
  const campaigns = {
    listBatches: vi.fn<CampaignReader['listBatches']>(),
    findBatch: vi
      .fn<CampaignReader['findBatch']>()
      .mockResolvedValue('found' in options ? options.found! : batch()),
    listFailureReasons: vi
      .fn<CampaignReader['listFailureReasons']>()
      .mockResolvedValue(options.reasons ?? []),
    listRecipients: vi.fn<CampaignReader['listRecipients']>(),
    listLineIds: vi.fn<CampaignReader['listLineIds']>(),
  }
  const locales = {
    byAppId: vi.fn<InstallationLocaleRepository['byAppId']>(),
    byInstallation: vi
      .fn<InstallationLocaleRepository['byInstallation']>()
      .mockResolvedValue(options.locale ?? 'pt'),
    save: vi.fn<InstallationLocaleRepository['save']>(),
  }
  const catalog = options.catalog ?? [{ id: '4821', name: 'Marketing' }]
  const lines = {
    listLines: vi
      .fn<SendLineCatalog['listLines']>()
      .mockImplementation(() =>
        catalog instanceof Error
          ? Promise.reject(catalog)
          : Promise.resolve(catalog),
      ),
  }
  const sut = new GetCampaign(campaigns, locales, lines, 90)
  return { sut, campaigns, locales, lines }
}

describe('GetCampaign', () => {
  it('campanha inexistente, de outra instalação ou vencida é o mesmo "não encontrada"', async () => {
    const { sut, campaigns, locales } = build({ found: null })

    await expect(
      sut.execute({ ...identity, batchId: 'batch-de-outro' }),
    ).rejects.toBeInstanceOf(CampaignNotFoundError)

    expect(campaigns.findBatch).toHaveBeenCalledWith('batch-de-outro', {
      domainId: 'domain-1',
      appCode: 'crmthink.thinkzap',
    })
    // Nada mais é lido: o 404 não revela que o lote existe em outra instalação.
    expect(campaigns.listFailureReasons).not.toHaveBeenCalled()
    expect(locales.byInstallation).not.toHaveBeenCalled()
  })

  it('devolve o andamento, a linha e o template', async () => {
    const { sut } = build()

    const detail = await sut.execute({ ...identity, batchId: 'batch-1' })

    expect(detail).toMatchObject({
      id: 'batch-1',
      startedAt: '2026-11-30T10:00:00.000Z',
      lastAt: '2026-11-30T10:20:00.000Z',
      line: { id: '4821', name: 'Marketing' },
      template: { name: 'promo', language: 'pt_BR' },
      progress: { total: 100, sent: 60, failed: 40 },
      retentionDays: 90,
    })
  })

  it('ranking: motivo traduzido, código da Meta e contagem, na ordem do repositório', async () => {
    const { sut } = build({
      reasons: [
        { code: '131049', reason: 'Re-engagement', count: 40 },
        { code: '131026', reason: null, count: 3 },
      ],
    })

    const detail = await sut.execute({ ...identity, batchId: 'batch-1' })

    expect(detail.failureReasons.map(r => [r.code, r.count])).toEqual([
      ['131049', 40],
      ['131026', 3],
    ])
    expect(detail.failureReasons[0]?.reason).toContain('engajamento')
    expect(detail.failureReasons[1]?.reason).toContain('WhatsApp')
  })

  it.each([
    ['pt', 'engajamento'],
    ['en', 'engagement'],
    ['es', 'compromiso'],
  ] as const)(
    'traduz o motivo no idioma da instalação (%s)',
    async (locale, word) => {
      const { sut } = build({
        locale,
        reasons: [{ code: '131049', reason: null, count: 1 }],
      })

      const detail = await sut.execute({ ...identity, batchId: 'batch-1' })

      expect(detail.failureReasons[0]?.reason).toContain(word)
    },
  )

  it('falha sem código nem texto vira "motivo não informado", nunca vazio', async () => {
    const { sut } = build({
      reasons: [{ code: null, reason: null, count: 2 }],
    })

    const detail = await sut.execute({ ...identity, batchId: 'batch-1' })

    expect(detail.failureReasons[0]?.reason).toBe('motivo não informado')
  })

  it('campanha sem falha não consulta o ranking e devolve lista vazia', async () => {
    const { sut, campaigns } = build({
      found: batch({ counts: counts({ failed: 0, total: 60 }) }),
    })

    const detail = await sut.execute({ ...identity, batchId: 'batch-1' })

    expect(detail.failureReasons).toEqual([])
    expect(campaigns.listFailureReasons).not.toHaveBeenCalled()
  })

  it('catálogo indisponível mostra o id da linha como nome', async () => {
    const { sut } = build({ catalog: new Error('contexto fora') })

    const detail = await sut.execute({ ...identity, batchId: 'batch-1' })

    expect(detail.line).toEqual({ id: '4821', name: '4821' })
  })

  it('campanha por linha Z-API não tem template', async () => {
    const { sut } = build({
      found: batch({ smsSenderCode: 'thinkzap_sms_4821' }),
    })

    const detail = await sut.execute({ ...identity, batchId: 'batch-1' })

    expect(detail.template).toBeNull()
  })
})
