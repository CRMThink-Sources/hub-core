import { describe, expect, it, vi } from 'vitest'

import { ListCampaigns } from '@/modules/thinkzap/application/list-campaigns'
import { normalizeCampaignListFilters } from '@/modules/thinkzap/domain/campaign-list-filters'
import type { CampaignReader } from '@/modules/thinkzap/domain/ports/campaign-reader.port'
import type { SendLineCatalog } from '@/modules/thinkzap/domain/ports/send-list-lookups.port'
import type {
  CampaignBatchSummary,
  CampaignCounts,
} from '@/modules/thinkzap/infra/persistence/repositories/prisma-campaign.repository'

const now = new Date('2026-11-30T12:00:00.000Z')
const identity = { domainId: 'domain-1', appCode: 'crmthink.thinkzap' }
const filters = normalizeCampaignListFilters({}, now)

const counts = (overrides: Partial<CampaignCounts> = {}): CampaignCounts => ({
  total: 0,
  waiting: 0,
  sent: 0,
  delivered: 0,
  read: 0,
  failed: 0,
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
  counts: counts({ total: 1, sent: 1 }),
  ...overrides,
})

function build(
  options: {
    batches?: CampaignBatchSummary[]
    total?: number
    lineIds?: string[]
    catalog?: { id: string; name: string }[] | Error
  } = {},
) {
  const campaigns = {
    listBatches: vi.fn<CampaignReader['listBatches']>().mockResolvedValue({
      items: options.batches ?? [],
      total: options.total ?? options.batches?.length ?? 0,
    }),
    findBatch: vi.fn<CampaignReader['findBatch']>(),
    listFailureReasons: vi.fn<CampaignReader['listFailureReasons']>(),
    listRecipients: vi.fn<CampaignReader['listRecipients']>(),
    listLineIds: vi
      .fn<CampaignReader['listLineIds']>()
      .mockResolvedValue(options.lineIds ?? []),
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
  const sut = new ListCampaigns(campaigns, lines, 90, 30)
  return { sut, campaigns, lines }
}

describe('ListCampaigns', () => {
  it('consulta só a instalação do token, com os filtros recebidos', async () => {
    const { sut, campaigns } = build()

    await sut.execute({ ...identity, filters })

    expect(campaigns.listBatches).toHaveBeenCalledWith(filters, {
      domainId: 'domain-1',
      appCode: 'crmthink.thinkzap',
    })
    expect(campaigns.listLineIds).toHaveBeenCalledWith({
      domainId: 'domain-1',
      appCode: 'crmthink.thinkzap',
    })
  })

  it('mostra Enviados, Entregues e Lidos como funil: entregues incluem lidos e enviados incluem os dois', async () => {
    // 100 destinatários: 90 aceitos, 60 entregues (30 deles lidos), 10 falhos.
    const { sut } = build({
      batches: [
        batch({
          counts: counts({
            total: 100,
            sent: 30,
            delivered: 30,
            read: 30,
            failed: 10,
          }),
        }),
      ],
    })

    const out = await sut.execute({ ...identity, filters })

    expect(out.items[0]?.progress).toEqual({
      total: 100,
      waiting: 0,
      sent: 90,
      delivered: 60,
      read: 30,
      failed: 10,
      unknown: 0,
    })
  })

  it('campanha em andamento mostra quantos aguardam', async () => {
    const { sut } = build({
      batches: [
        batch({ counts: counts({ total: 50, waiting: 20, sent: 30 }) }),
      ],
    })

    const out = await sut.execute({ ...identity, filters })

    expect(out.items[0]?.progress).toMatchObject({
      total: 50,
      waiting: 20,
      sent: 30,
    })
  })

  it('devolve o template declarado no CODE e null em sender de linha', async () => {
    const { sut } = build({
      batches: [
        batch({
          batchId: 'b1',
          smsSenderCode: 'thinkzap_sms.4821.promo.pt_BR',
        }),
        batch({ batchId: 'b2', smsSenderCode: 'thinkzap_sms_4821' }),
        batch({ batchId: 'b3', smsSenderCode: 'outro_app_9' }),
        batch({ batchId: 'b4', smsSenderCode: null }),
      ],
    })

    const out = await sut.execute({ ...identity, filters })

    expect(out.items.map(item => item.template)).toEqual([
      { name: 'promo', language: 'pt_BR' },
      null,
      null,
      null,
    ])
  })

  it('formata as datas em ISO e identifica a campanha pelo lote', async () => {
    const { sut } = build({ batches: [batch()] })

    const out = await sut.execute({ ...identity, filters })

    expect(out.items[0]).toMatchObject({
      id: 'batch-1',
      startedAt: '2026-11-30T10:00:00.000Z',
      lastAt: '2026-11-30T10:20:00.000Z',
      line: { id: '4821', name: 'Marketing' },
    })
  })

  it('linha fora do catálogo ou catálogo indisponível mostram o id', async () => {
    const missing = build({
      batches: [batch({ subscriptionItemId: '9999' })],
      lineIds: ['9999'],
    })
    const down = build({
      batches: [batch()],
      lineIds: ['4821'],
      catalog: new Error('contexto fora'),
    })

    const a = await missing.sut.execute({ ...identity, filters })
    const b = await down.sut.execute({ ...identity, filters })

    expect(a.items[0]?.line).toEqual({ id: '9999', name: '9999' })
    expect(a.lines).toEqual([{ id: '9999', name: '9999' }])
    expect(b.items[0]?.line).toEqual({ id: '4821', name: '4821' })
  })

  it('ordena as opções de linha por nome', async () => {
    const { sut } = build({
      lineIds: ['2', '1'],
      catalog: [
        { id: '1', name: 'Vendas' },
        { id: '2', name: 'Cobrança' },
      ],
    })

    const out = await sut.execute({ ...identity, filters })

    expect(out.lines.map(line => line.name)).toEqual(['Cobrança', 'Vendas'])
  })

  it('devolve paginação, retenção e a janela de agrupamento para a tela explicar', async () => {
    const { sut } = build({ batches: [batch()], total: 41 })

    const out = await sut.execute({ ...identity, filters })

    expect(out).toMatchObject({
      total: 41,
      page: 1,
      limit: 20,
      retentionDays: 90,
      batchWindowMinutes: 30,
    })
  })

  it('a lista não carrega telefone nem texto de mensagem', async () => {
    const { sut } = build({ batches: [batch()] })

    const out = await sut.execute({ ...identity, filters })

    const json = JSON.stringify(out)
    expect(json).not.toMatch(/destination|message_to|text/i)
  })
})
