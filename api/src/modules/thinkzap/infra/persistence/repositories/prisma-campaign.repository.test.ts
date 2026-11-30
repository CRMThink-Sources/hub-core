import { beforeEach, describe, expect, it, vi } from 'vitest'

/** O que o teste lê dos argumentos do cliente Prisma: só o `where`. */
type QueryArgs = {
  where: Record<string, unknown> & { AND?: Record<string, unknown>[] }
}

const { queryRawMock, findManyMock, groupByMock } = vi.hoisted(() => ({
  queryRawMock: vi.fn<(query: Prisma.Sql) => Promise<unknown[]>>(),
  findManyMock: vi.fn<(args: QueryArgs) => Promise<unknown[]>>(),
  groupByMock: vi.fn<(args: QueryArgs) => Promise<unknown[]>>(),
}))

vi.mock('@/config/prisma', () => ({
  prisma: {
    $queryRaw: queryRawMock,
    thinkzapWidgetOutbox: { findMany: findManyMock, groupBy: groupByMock },
  },
}))

import type { Prisma } from '@/prisma/client'
import {
  normalizeCampaignListFilters,
  normalizeCampaignRecipientFilters,
  type CampaignListFiltersInput,
  type CampaignRecipientFiltersInput,
} from '@/modules/thinkzap/domain/campaign-list-filters'
import {
  PrismaCampaignRepository,
  type CampaignScope,
} from './prisma-campaign.repository'

const now = new Date('2026-11-30T12:00:00.000Z')
const daysAgo = (days: number) =>
  new Date(now.getTime() - days * 24 * 60 * 60 * 1000)

const sut = () => new PrismaCampaignRepository(() => now)

const scope: CampaignScope = {
  domainId: 'domain-1',
  appCode: 'crmthink.thinkzap',
}

const listFilters = (input: CampaignListFiltersInput = {}) =>
  normalizeCampaignListFilters(input, now)
const recipientFilters = (input: CampaignRecipientFiltersInput = {}) =>
  normalizeCampaignRecipientFilters(input)

const batchRow = (overrides: Record<string, unknown> = {}) => ({
  batchId: 'batch-1',
  startedAt: new Date('2026-11-30T10:00:00.000Z'),
  lastAt: new Date('2026-11-30T10:20:00.000Z'),
  senderCode: 'thinkzap_sms.4821.promo.pt_BR',
  subscriptionItemId: '4821',
  total: 100n,
  waiting: 0n,
  sent: '30',
  delivered: 30,
  read: 30n,
  failed: 10n,
  unknown: null,
  ...overrides,
})

const dbRow = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  clientMessageId: `client-${id}`,
  instanceId: 'inst-1',
  subscriptionItemId: '4821',
  domainId: 'domain-1',
  appCode: 'crmthink.thinkzap',
  destination: '5511999999999',
  text: 'Olá',
  entity: '',
  entityId: '',
  kind: 'TEXT',
  templateName: null,
  templateLanguage: null,
  templateParameters: null,
  templateButtonParameters: null,
  templateHeaderImageUrl: null,
  buttonPayload: null,
  status: 'SENT',
  providerMessageId: 'wamid-1',
  timelineNotifiedAt: null,
  attempts: 1,
  lastError: null,
  operatorBitrixUserId: null,
  smsSenderCode: 'thinkzap_sms.4821',
  smsMessageId: `sms-${id}`,
  campaignBatchId: 'batch-1',
  origin: 'SMS_CAMPAIGN',
  mediaType: null,
  mediaSource: null,
  fileName: null,
  caption: null,
  dispatchGroupId: null,
  partIndex: null,
  dispatchMeta: null,
  bitrixMessageId: null,
  bitrixChatId: null,
  originContext: null,
  sendNoticeId: null,
  deliveredAt: null,
  readAt: null,
  rejectedAt: null,
  failureCode: null,
  failureReason: null,
  queueSeq: null,
  cadenceWaitUntil: null,
  reprocessCount: 0,
  lastReprocessedAt: null,
  lastReprocessedBy: null,
  createdAt: new Date('2026-11-30T10:00:00.000Z'),
  updatedAt: new Date('2026-11-30T10:00:00.000Z'),
  sentAt: null,
  ...overrides,
})

/** O SQL com `?`, e os valores: o que prova que nada do usuário foi interpolado. */
const lastQuery = (index = 0) => {
  const query = queryRawMock.mock.calls[index]![0]
  return { sql: query.sql, values: query.values }
}

beforeEach(() => {
  queryRawMock.mockReset()
  findManyMock.mockReset()
  groupByMock.mockReset()
})

describe('PrismaCampaignRepository.listBatches', () => {
  it('devolve as campanhas com as contagens convertidas para número', async () => {
    queryRawMock
      .mockResolvedValueOnce([batchRow()])
      .mockResolvedValueOnce([{ total: 3n }])

    const page = await sut().listBatches(listFilters(), scope)

    expect(page.total).toBe(3)
    expect(page.items).toEqual([
      {
        batchId: 'batch-1',
        startedAt: new Date('2026-11-30T10:00:00.000Z'),
        lastAt: new Date('2026-11-30T10:20:00.000Z'),
        smsSenderCode: 'thinkzap_sms.4821.promo.pt_BR',
        subscriptionItemId: '4821',
        counts: {
          total: 100,
          waiting: 0,
          sent: 30,
          delivered: 30,
          read: 30,
          failed: 10,
          unknown: 0,
        },
      },
    ])
  })

  it('filtra pela instalação e só por campanha com lote, e agrupa por lote', async () => {
    queryRawMock.mockResolvedValue([])

    await sut().listBatches(listFilters(), scope)

    for (const index of [0, 1]) {
      const { sql, values } = lastQuery(index)
      expect(sql).toContain('o.domain_id = ?')
      expect(sql).toContain('o.app_code = ?')
      expect(sql).toContain('o.sms_message_id IS NOT NULL')
      expect(sql).toContain('o.campaign_batch_id IS NOT NULL')
      expect(sql).toContain('GROUP BY o.campaign_batch_id')
      expect(values).toContain('domain-1')
      expect(values).toContain('crmthink.thinkzap')
    }
  })

  it('o período filtra a campanha pelo início (HAVING), não as rows', async () => {
    queryRawMock.mockResolvedValue([])
    const filters = listFilters({ from: daysAgo(10), to: daysAgo(2) })

    await sut().listBatches(filters, scope)

    const { sql, values } = lastQuery(0)
    expect(sql).toContain('HAVING MIN(o.created_at) >= ?')
    expect(sql).toContain('MIN(o.created_at) <= ?')
    expect(values).toContain(filters.from)
    expect(values).toContain(filters.to)
  })

  it('reaplica o piso da retenção mesmo que o filtro peça mais antigo', async () => {
    queryRawMock.mockResolvedValue([])
    const filters = { ...listFilters(), from: daysAgo(400) }

    await sut().listBatches(filters, scope)

    const { values } = lastQuery(0)
    expect(values).toContainEqual(daysAgo(90))
    expect(values).not.toContainEqual(daysAgo(400))
  })

  it('usa a retenção configurada quando menor que 90 dias', async () => {
    queryRawMock.mockResolvedValue([])
    const filters = { ...listFilters(), from: daysAgo(60) }

    await new PrismaCampaignRepository(() => now, 30).listBatches(
      filters,
      scope,
    )

    expect(lastQuery(0).values).toContainEqual(daysAgo(30))
  })

  it('a linha e o texto do usuário vão como parâmetro, nunca no SQL', async () => {
    queryRawMock.mockResolvedValue([])
    const injected = "4821' OR '1'='1"

    await sut().listBatches(listFilters({ line: injected }), scope)

    const { sql, values } = lastQuery(0)
    expect(sql).not.toContain("OR '1'='1")
    expect(sql).toContain('o.subscription_item_id = ?')
    expect(values).toContain(injected)
  })

  it('pagina com LIMIT e OFFSET parametrizados', async () => {
    queryRawMock.mockResolvedValue([])

    await sut().listBatches(listFilters({ page: 3, limit: 10 }), scope)

    const { sql, values } = lastQuery(0)
    expect(sql).toContain('LIMIT ? OFFSET ?')
    expect(values.slice(-2)).toEqual([10, 20])
  })

  it('sem campanha devolve lista vazia e total 0', async () => {
    queryRawMock.mockResolvedValue([])

    await expect(sut().listBatches(listFilters(), scope)).resolves.toEqual({
      items: [],
      total: 0,
    })
  })
})

describe('estado de cada destinatário no SQL', () => {
  /**
   * O `CASE` do SQL só roda no banco (conferido em staging); aqui se trava a
   * precedência que ele copia de `summarize`: falha > sem confirmação > na fila > lido >
   * entregue > enviado. Em especial, a recusa só conta como falha **sem** entrega nem
   * leitura confirmada, e a entrega prevalece sobre ela.
   */
  it('mantém a precedência de summarize e deixa a entrega vencer a recusa', async () => {
    queryRawMock.mockResolvedValue([])

    await sut().listBatches(listFilters(), scope)

    const { sql } = lastQuery(0)
    const order = [
      "o.status = 'FAILED' OR (o.rejected_at IS NOT NULL AND o.delivered_at IS NULL AND o.read_at IS NULL)",
      "o.status = 'UNKNOWN'",
      "o.status IN ('PENDING', 'SENDING')",
      'o.read_at IS NOT NULL THEN',
      'o.delivered_at IS NOT NULL THEN',
    ].map(fragment => sql.indexOf(fragment))

    expect(order.every(position => position >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((x, y) => x - y))
  })
})

describe('PrismaCampaignRepository.findBatch', () => {
  it('devolve a campanha com as contagens', async () => {
    queryRawMock.mockResolvedValue([batchRow({ total: 5n, failed: 5n })])

    const batch = await sut().findBatch('batch-1', scope)

    expect(batch?.batchId).toBe('batch-1')
    expect(batch?.counts.total).toBe(5)
    const { sql, values } = lastQuery(0)
    expect(sql).toContain('o.campaign_batch_id = ?')
    expect(values).toEqual(expect.arrayContaining(['batch-1', 'domain-1']))
  })

  it('lote de outra instalação, vencido ou inexistente devolve null', async () => {
    queryRawMock.mockResolvedValue([])

    await expect(
      sut().findBatch('batch-de-outro', { ...scope, domainId: 'domain-2' }),
    ).resolves.toBeNull()

    expect(lastQuery(0).values).toContain('domain-2')
    expect(lastQuery(0).values).toContainEqual(daysAgo(90))
  })

  it('o id do lote vai como parâmetro, nunca no SQL', async () => {
    queryRawMock.mockResolvedValue([])
    const injected = "x' OR 1=1 --"

    await sut().findBatch(injected, scope)

    expect(lastQuery(0).sql).not.toContain('OR 1=1')
    expect(lastQuery(0).values).toContain(injected)
  })
})

describe('PrismaCampaignRepository.listFailureReasons', () => {
  it('devolve os motivos com a contagem em número, na ordem do banco', async () => {
    queryRawMock.mockResolvedValue([
      { code: '131049', reason: 'engajamento', count: 40n },
      { code: null, reason: null, count: '2' },
    ])

    await expect(sut().listFailureReasons('batch-1', scope)).resolves.toEqual([
      { code: '131049', reason: 'engajamento', count: 40 },
      { code: null, reason: null, count: 2 },
    ])

    const { sql } = lastQuery(0)
    expect(sql).toContain('GROUP BY o.failure_code')
    expect(sql).toContain('ORDER BY count DESC')
    // Só falha entra: a condição espelha `isFailed`.
    expect(sql).toContain("o.status = 'FAILED'")
    expect(sql).toContain('o.rejected_at IS NOT NULL')
  })
})

describe('PrismaCampaignRepository.listRecipients', () => {
  it('lê as rows da página e devolve na ordem do SQL', async () => {
    queryRawMock
      .mockResolvedValueOnce([{ id: 'b' }, { id: 'a' }])
      .mockResolvedValueOnce([{ total: 2n }])
    findManyMock.mockResolvedValue([dbRow('a'), dbRow('b')])

    const page = await sut().listRecipients(
      'batch-1',
      recipientFilters(),
      scope,
    )

    expect(page.total).toBe(2)
    expect(page.items.map(item => item.id)).toEqual(['b', 'a'])
    expect(page.items[0]?.campaignBatchId).toBe('batch-1')
  })

  it('a leitura das rows reaplica instalação, lote e retenção', async () => {
    queryRawMock
      .mockResolvedValueOnce([{ id: 'a' }])
      .mockResolvedValueOnce([{ total: 1n }])
    findManyMock.mockResolvedValue([dbRow('a')])

    await sut().listRecipients('batch-1', recipientFilters(), scope)

    const where = JSON.stringify(findManyMock.mock.calls[0]![0].where)
    expect(where).toContain('"domainId":"domain-1"')
    expect(where).toContain('"campaignBatchId":"batch-1"')
    expect(where).toContain('"smsMessageId":{"not":null}')
    expect(where).toContain('"id":{"in":["a"]}')
  })

  it('row que a retenção apagou entre as duas leituras some da página', async () => {
    queryRawMock
      .mockResolvedValueOnce([{ id: 'a' }, { id: 'gone' }])
      .mockResolvedValueOnce([{ total: 2n }])
    findManyMock.mockResolvedValue([dbRow('a')])

    const page = await sut().listRecipients(
      'batch-1',
      recipientFilters(),
      scope,
    )

    expect(page.items.map(item => item.id)).toEqual(['a'])
  })

  it('o status e o trecho do telefone entram como parâmetro, só com dígitos', async () => {
    queryRawMock.mockResolvedValue([])

    await sut().listRecipients(
      'batch-1',
      recipientFilters({
        status: 'failed',
        destination: "5511'; DROP TABLE x; --",
      }),
      scope,
    )

    const { sql, values } = lastQuery(0)
    expect(sql).not.toContain('DROP TABLE')
    expect(sql).toContain('o.destination LIKE ?')
    expect(values).toContain('%5511%')
    expect(values).toContain('FAILED')
  })

  it('o repositório não confia no chamador: curingas do LIKE são removidos', async () => {
    queryRawMock.mockResolvedValue([])

    await sut().listRecipients(
      'batch-1',
      { ...recipientFilters(), destination: '55%_11' },
      scope,
    )

    expect(lastQuery(0).values).toContain('%5511%')
  })

  it('lote de outra instalação devolve página vazia sem ler as rows', async () => {
    queryRawMock.mockResolvedValue([])

    const page = await sut().listRecipients(
      'batch-de-outro',
      recipientFilters(),
      { ...scope, domainId: 'domain-2' },
    )

    expect(page).toEqual({ items: [], total: 0 })
    expect(findManyMock).not.toHaveBeenCalled()
  })
})

describe('PrismaCampaignRepository.listLineIds', () => {
  it('lista as linhas com campanha da instalação dentro da retenção', async () => {
    groupByMock.mockResolvedValue([
      { subscriptionItemId: '4821' },
      { subscriptionItemId: '4900' },
    ])

    await expect(sut().listLineIds(scope)).resolves.toEqual(['4821', '4900'])

    const where = JSON.stringify(groupByMock.mock.calls[0]![0].where)
    expect(where).toContain('"domainId":"domain-1"')
    expect(where).toContain('"campaignBatchId":{"not":null}')
  })
})
