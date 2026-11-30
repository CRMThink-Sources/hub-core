import { describe, expect, it, vi } from 'vitest'
import { outboxRow } from '@/modules/thinkzap/application/helpers/outbox-row.fixture'
import { ListCampaignRecipients } from '@/modules/thinkzap/application/list-campaign-recipients'
import { normalizeCampaignRecipientFilters } from '@/modules/thinkzap/domain/campaign-list-filters'
import { CampaignNotFoundError } from '@/modules/thinkzap/domain/errors/campaign-not-found.error'
import type { CampaignReader } from '@/modules/thinkzap/domain/ports/campaign-reader.port'
import type { InstallationLocaleRepository } from '@/modules/thinkzap/domain/ports/installation-locale.port'
import type { CampaignBatchSummary } from '@/modules/thinkzap/infra/persistence/repositories/prisma-campaign.repository'
import type { WidgetOutboxRecord } from '@/modules/thinkzap/infra/persistence/repositories/prisma-widget-outbox.repository'

const identity = { domainId: 'domain-1', appCode: 'crmthink.thinkzap' }
const filters = normalizeCampaignRecipientFilters({})
const at = (iso: string) => new Date(iso)

const batchSummary: CampaignBatchSummary = {
  batchId: 'batch-1',
  startedAt: at('2026-11-30T10:00:00.000Z'),
  lastAt: at('2026-11-30T10:20:00.000Z'),
  smsSenderCode: 'thinkzap_sms.4821.promo.pt_BR',
  subscriptionItemId: '4821',
  counts: {
    total: 1,
    waiting: 0,
    sent: 1,
    delivered: 0,
    read: 0,
    failed: 0,
    unknown: 0,
  },
}

function build(
  options: {
    rows?: WidgetOutboxRecord[]
    total?: number
    found?: CampaignBatchSummary | null
    locale?: 'pt' | 'en' | 'es'
  } = {},
) {
  const campaigns = {
    listBatches: vi.fn<CampaignReader['listBatches']>(),
    findBatch: vi
      .fn<CampaignReader['findBatch']>()
      .mockResolvedValue('found' in options ? options.found! : batchSummary),
    listFailureReasons: vi.fn<CampaignReader['listFailureReasons']>(),
    listRecipients: vi
      .fn<CampaignReader['listRecipients']>()
      .mockResolvedValue({
        items: options.rows ?? [],
        total: options.total ?? options.rows?.length ?? 0,
      }),
    listLineIds: vi.fn<CampaignReader['listLineIds']>(),
  }
  const locales = {
    byAppId: vi.fn<InstallationLocaleRepository['byAppId']>(),
    byInstallation: vi
      .fn<InstallationLocaleRepository['byInstallation']>()
      .mockResolvedValue(options.locale ?? 'pt'),
    save: vi.fn<InstallationLocaleRepository['save']>(),
  }
  return { sut: new ListCampaignRecipients(campaigns, locales), campaigns }
}

const row = (overrides: Partial<WidgetOutboxRecord>) =>
  outboxRow({
    origin: 'SMS_CAMPAIGN',
    smsMessageId: 'sms-1',
    campaignBatchId: 'batch-1',
    ...overrides,
  })

describe('ListCampaignRecipients', () => {
  it('lote de outra instalação ou inexistente é o mesmo "não encontrada"', async () => {
    const { sut } = build({ found: null })

    await expect(
      sut.execute({ ...identity, batchId: 'batch-de-outro', filters }),
    ).rejects.toBeInstanceOf(CampaignNotFoundError)
  })

  it('consulta pela instalação do token e repassa o filtro, a página e o limite', async () => {
    const { sut, campaigns } = build()
    const typed = normalizeCampaignRecipientFilters({
      status: 'failed',
      destination: '5511',
      page: 2,
      limit: 10,
    })

    const out = await sut.execute({
      ...identity,
      batchId: 'batch-1',
      filters: typed,
    })

    expect(campaigns.listRecipients).toHaveBeenCalledWith('batch-1', typed, {
      domainId: 'domain-1',
      appCode: 'crmthink.thinkzap',
    })
    expect(out).toMatchObject({ page: 2, limit: 10 })
  })

  it('mostra o estado de cada destinatário, com o telefone completo e os horários', async () => {
    const { sut } = build({
      rows: [
        row({
          id: 'read',
          destination: '5511999990001',
          deliveredAt: at('2026-11-30T10:01:00.000Z'),
          readAt: at('2026-11-30T10:02:00.000Z'),
        }),
        row({
          id: 'delivered',
          deliveredAt: at('2026-11-30T10:01:00.000Z'),
        }),
        row({ id: 'sent' }),
        row({ id: 'waiting', status: 'PENDING' }),
      ],
    })

    const out = await sut.execute({
      ...identity,
      batchId: 'batch-1',
      filters,
    })

    expect(out.items.map(item => [item.id, item.status])).toEqual([
      ['read', 'READ'],
      ['delivered', 'DELIVERED'],
      ['sent', 'SENT'],
      ['waiting', 'WAITING'],
    ])
    expect(out.items[0]).toMatchObject({
      destination: '5511999990001',
      timestamps: {
        deliveredAt: '2026-11-30T10:01:00.000Z',
        readAt: '2026-11-30T10:02:00.000Z',
        rejectedAt: null,
      },
    })
    expect(out.items[0]?.failureReason).toBeNull()
  })

  it('recusa da Meta mostra Falhou com o motivo traduzido', async () => {
    const { sut } = build({
      rows: [
        row({
          id: 'refused',
          rejectedAt: at('2026-11-30T10:03:00.000Z'),
          failureCode: '131049',
          failureReason: 'Re-engagement',
        }),
      ],
    })

    const out = await sut.execute({
      ...identity,
      batchId: 'batch-1',
      filters,
    })

    expect(out.items[0]).toMatchObject({
      status: 'FAILED',
      timestamps: { rejectedAt: '2026-11-30T10:03:00.000Z' },
    })
    expect(out.items[0]?.failureReason).toContain('engajamento')
  })

  it('entrega prevalece sobre uma recusa registrada depois', async () => {
    const { sut } = build({
      rows: [
        row({
          deliveredAt: at('2026-11-30T10:01:00.000Z'),
          rejectedAt: at('2026-11-30T10:03:00.000Z'),
          failureCode: '131049',
        }),
      ],
    })

    const out = await sut.execute({
      ...identity,
      batchId: 'batch-1',
      filters,
    })

    expect(out.items[0]?.status).toBe('DELIVERED')
    expect(out.items[0]?.failureReason).toBeNull()
  })

  it('sem confirmação não mostra o erro cru e pede conferência', async () => {
    const { sut } = build({
      rows: [
        row({ status: 'UNKNOWN', lastError: 'timeout of 30000ms exceeded' }),
      ],
    })

    const out = await sut.execute({
      ...identity,
      batchId: 'batch-1',
      filters,
    })

    expect(out.items[0]?.status).toBe('UNKNOWN')
    expect(out.items[0]?.failureReason).not.toContain('timeout')
    expect(out.items[0]?.failureReason).not.toBe('')
  })

  it('falha da fila sem recusa do provedor nunca fica com motivo vazio', async () => {
    const { sut } = build({
      rows: [row({ status: 'FAILED', lastError: null })],
    })

    const out = await sut.execute({
      ...identity,
      batchId: 'batch-1',
      filters,
    })

    expect(out.items[0]).toMatchObject({
      status: 'FAILED',
      failureReason: 'motivo não informado',
    })
  })

  it('devolve o total do repositório sem refiltrar em memória', async () => {
    const { sut } = build({ rows: [row({ id: 'a' })], total: 500 })

    const out = await sut.execute({
      ...identity,
      batchId: 'batch-1',
      filters: normalizeCampaignRecipientFilters({ status: 'failed' }),
    })

    // O repositório já filtrou; a linha SENT continua na página e o total é o dele.
    expect(out.items).toHaveLength(1)
    expect(out.total).toBe(500)
  })
})
