import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  createMock,
  findUniqueMock,
  createManyMock,
  findManyMock,
  updateManyMock,
  countMock,
  deleteManyMock,
  domainFindManyMock,
  portalUserFindUniqueMock,
} = vi.hoisted(() => ({
  createMock: vi.fn(),
  findUniqueMock: vi.fn(),
  createManyMock: vi.fn(),
  findManyMock: vi.fn(),
  updateManyMock: vi.fn(),
  countMock: vi.fn(),
  deleteManyMock: vi.fn(),
  domainFindManyMock: vi.fn(),
  portalUserFindUniqueMock: vi.fn(),
}))

vi.mock('@/config/prisma', () => ({
  prisma: {
    thinkzapWidgetOutbox: {
      create: createMock,
      findUnique: findUniqueMock,
      createMany: createManyMock,
      findMany: findManyMock,
      updateMany: updateManyMock,
      deleteMany: deleteManyMock,
      count: countMock,
    },
    domain: { findMany: domainFindManyMock },
    portalUser: { findUnique: portalUserFindUniqueMock },
  },
}))

import { TRACKED_SEND_ORIGINS } from '@/modules/thinkzap/domain/send-notice'
import {
  CreateWidgetOutboxInput,
  PrismaWidgetOutboxRepository,
} from './prisma-widget-outbox.repository'

const sut = () => new PrismaWidgetOutboxRepository()

const dbRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'outbox-1',
  clientMessageId: 'client-1',
  instanceId: 'inst-1',
  subscriptionItemId: 'i1',
  domainId: 'domain-1',
  appCode: 'crmthink.thinkzap',
  destination: '5511999999999',
  text: 'Olá',
  entity: 'deal',
  entityId: '42',
  kind: 'TEMPLATE',
  templateName: 'order_update',
  templateLanguage: 'pt_BR',
  templateParameters: ['Maria'],
  templateButtonParameters: null,
  templateHeaderImageUrl: null,
  buttonPayload: null,
  status: 'PENDING',
  providerMessageId: null,
  timelineNotifiedAt: null,
  attempts: 0,
  lastError: null,
  operatorBitrixUserId: null,
  smsSenderCode: null,
  smsMessageId: null,
  origin: 'WIDGET',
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
  rejectedAt: null,
  failureCode: null,
  failureReason: null,
  queueSeq: null,
  cadenceWaitUntil: null,
  reprocessCount: 0,
  lastReprocessedAt: null,
  lastReprocessedBy: null,
  createdAt: new Date('2026-10-16T12:00:00.000Z'),
  updatedAt: new Date('2026-10-16T12:00:00.000Z'),
  sentAt: null,
  ...overrides,
})

const input: CreateWidgetOutboxInput = {
  kind: 'TEMPLATE',
  clientMessageId: 'client-1',
  instanceId: 'inst-1',
  subscriptionItemId: 'i1',
  domainId: 'domain-1',
  appCode: 'crmthink.thinkzap',
  destination: '5511999999999',
  text: 'Olá',
  entity: 'deal',
  entityId: '42',
  templateName: 'order_update',
  templateLanguage: 'pt_BR',
  templateParameters: ['Maria'],
}

const createData = (): Record<string, unknown> =>
  (createMock.mock.calls[0]?.[0] as { data: Record<string, unknown> }).data

describe('PrismaWidgetOutboxRepository — botões de template', () => {
  beforeEach(() => {
    createMock.mockReset().mockResolvedValue(dbRow())
    findUniqueMock.mockReset().mockResolvedValue(null)
  })

  it('grava os nomes das variáveis de template nomeado e omite a coluna sem eles', async () => {
    await sut().create({ ...input, templateParameterNames: ['nome'] })
    expect(createData().templateParameterNames).toEqual(['nome'])

    createMock.mockClear()
    await sut().create({ ...input })
    expect(createData()).not.toHaveProperty('templateParameterNames')
  })

  it('grava os valores dos botões dinâmicos', async () => {
    const buttons = [{ index: 1, subType: 'URL' as const, value: 'PED-1' }]

    await sut().create({ ...input, templateButtonParameters: buttons })

    expect(createData().templateButtonParameters).toEqual(buttons)
  })

  it('omite a coluna quando a lista de botões é vazia ou ausente', async () => {
    await sut().create({ ...input, templateButtonParameters: [] })
    await sut().create(input)

    for (const [call] of createMock.mock.calls as [{ data: object }][]) {
      expect(call.data).not.toHaveProperty('templateButtonParameters')
    }
  })

  it('lê os valores gravados', async () => {
    const buttons = [{ index: 0, subType: 'COPY_CODE', value: 'BLACK10' }]
    findUniqueMock.mockResolvedValue(
      dbRow({ templateButtonParameters: buttons }),
    )

    const record = await sut().findById('outbox-1')

    expect(record?.templateButtonParameters).toEqual(buttons)
  })

  it('row antiga, sem a coluna, lê null', async () => {
    findUniqueMock.mockResolvedValue(dbRow())

    const record = await sut().findById('outbox-1')

    expect(record?.templateButtonParameters).toBeNull()
  })

  it('JSON com formato inesperado lê null em vez de quebrar', async () => {
    findUniqueMock.mockResolvedValue(
      dbRow({ templateButtonParameters: [{ index: 'x', value: 1 }] }),
    )

    const record = await sut().findById('outbox-1')

    expect(record?.templateButtonParameters).toBeNull()
  })
})

describe('PrismaWidgetOutboxRepository — partes, grupo e cadência', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    createManyMock.mockResolvedValue({ count: 0 })
    updateManyMock.mockResolvedValue({ count: 1 })
  })

  const part = (i: number) => ({
    ...input,
    kind: 'MEDIA' as const,
    origin: 'WIDGET_ATTACHMENT' as const,
    clientMessageId: `client-${i}`,
    dispatchGroupId: 'g-1',
    partIndex: i,
    mediaType: 'image' as const,
    mediaSource: { kind: 'url', url: `https://x/${i}.png` },
  })

  it('createParts grava ignorando duplicadas e devolve na ordem da entrada', async () => {
    findManyMock.mockResolvedValue([
      dbRow({ id: 'r2', clientMessageId: 'client-1', partIndex: 1 }),
      dbRow({ id: 'r1', clientMessageId: 'client-0', partIndex: 0 }),
    ])

    const rows = await sut().createParts([part(0), part(1)])

    expect(createManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    )
    const data = (createManyMock.mock.calls[0]![0] as { data: object[] }).data
    expect(data[0]).toMatchObject({
      mediaSource: { kind: 'url', url: 'https://x/0.png' },
      dispatchGroupId: 'g-1',
      origin: 'WIDGET_ATTACHMENT',
    })
    expect(rows.map(r => r.id)).toEqual(['r1', 'r2'])
  })

  it('createParts vazio não toca o banco', async () => {
    expect(await sut().createParts([])).toEqual([])
    expect(createManyMock).not.toHaveBeenCalled()
  })

  it('lê os campos novos da row', async () => {
    findUniqueMock.mockResolvedValue(
      dbRow({
        origin: 'OPERATOR',
        kind: 'MEDIA',
        mediaType: 'audio',
        mediaSource: { kind: 'bitrix-disk', fileId: '9' },
        queueSeq: 7,
        mediaTypeInvalid: undefined,
      }),
    )

    const record = await sut().findById('outbox-1')

    expect(record).toMatchObject({
      origin: 'OPERATOR',
      mediaType: 'audio',
      mediaSource: { kind: 'bitrix-disk', fileId: '9' },
      queueSeq: 7,
    })
  })

  it('mediaType desconhecido lê null', async () => {
    findUniqueMock.mockResolvedValue(dbRow({ mediaType: 'gif' }))
    expect((await sut().findById('outbox-1'))?.mediaType).toBeNull()
  })

  it('setQueueSeq só grava a primeira posição', async () => {
    await sut().setQueueSeq('outbox-1', 3)
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { id: 'outbox-1', queueSeq: null },
      data: { queueSeq: 3 },
    })
  })

  it('markWaiting só marca row pendente', async () => {
    const until = new Date('2026-10-21T13:05:40.000Z')
    await sut().markWaiting('outbox-1', until)
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { id: 'outbox-1', status: 'PENDING' },
      data: { cadenceWaitUntil: until },
    })
  })

  it('groupOutcome devolve as partes ordenadas', async () => {
    findManyMock.mockResolvedValue([
      dbRow({ id: 'a', partIndex: 0, status: 'SENT' }),
      dbRow({ id: 'b', partIndex: 1, status: 'FAILED', lastError: 'x' }),
    ])

    const parts = await sut().groupOutcome('g-1')

    expect(findManyMock).toHaveBeenCalledWith({
      where: { dispatchGroupId: 'g-1' },
      orderBy: { partIndex: 'asc' },
    })
    expect(parts.map(p => [p.id, p.status])).toEqual([
      ['a', 'SENT'],
      ['b', 'FAILED'],
    ])
  })

  it('claimGroupTimelineNotification: das concorrentes, só uma vence', async () => {
    let notified = false
    updateManyMock.mockImplementation(() => {
      if (notified) return Promise.resolve({ count: 0 })
      notified = true
      return Promise.resolve({ count: 1 })
    })

    const results = await Promise.all([
      sut().claimGroupTimelineNotification('g-1'),
      sut().claimGroupTimelineNotification('g-1'),
    ])

    expect(results.filter(Boolean)).toHaveLength(1)
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { dispatchGroupId: 'g-1', partIndex: 0, timelineNotifiedAt: null },
      data: { timelineNotifiedAt: expect.any(Date) as Date },
    })
  })

  it('findLiveIds filtra PENDING e SENDING', async () => {
    findManyMock.mockResolvedValue([{ id: 'a' }])
    expect(await sut().findLiveIds(['a', 'b'])).toEqual(new Set(['a']))
  })

  it('findByClientMessageIds é escopado pela instalação', async () => {
    findManyMock.mockResolvedValue([dbRow()])
    await sut().findByClientMessageIds('domain-1', ['client-1'])
    expect(findManyMock).toHaveBeenCalledWith({
      where: { domainId: 'domain-1', clientMessageId: { in: ['client-1'] } },
    })
  })
})

describe('PrismaWidgetOutboxRepository — falhas de envio', () => {
  const from = new Date('2026-10-27T00:00:00.000Z')
  const to = new Date('2026-10-27T23:59:59.999Z')
  const baseFilters = {
    statuses: ['FAILED' as const, 'UNKNOWN' as const],
    from,
    to,
    page: 2,
    limit: 20,
  }

  beforeEach(() => {
    findManyMock.mockReset().mockResolvedValue([dbRow({ status: 'FAILED' })])
    countMock.mockReset().mockResolvedValue(21)
    findUniqueMock.mockReset()
    updateManyMock.mockReset()
    portalUserFindUniqueMock.mockReset()
    domainFindManyMock
      .mockReset()
      .mockResolvedValue([
        { id: 'domain-1', name: 'querobombinhas.bitrix24.com.br' },
      ])
  })

  it('filtra por status, período e origem, mais recentes primeiro e paginado', async () => {
    const result = await sut().listFailures({
      ...baseFilters,
      origin: 'OPERATOR',
    })

    const [args] = findManyMock.mock.calls[0]! as [Record<string, unknown>]
    expect(args).toMatchObject({
      where: {
        status: { in: ['FAILED', 'UNKNOWN'] },
        createdAt: { gte: from, lte: to },
        origin: 'OPERATOR',
      },
      orderBy: { createdAt: 'desc' },
      skip: 20,
      take: 20,
    })
    expect(result.total).toBe(21)
    expect(result.items[0]).toMatchObject({
      id: 'outbox-1',
      domainName: 'querobombinhas.bitrix24.com.br',
    })
  })

  it('filtro de portal resolve o nome em ids antes de consultar', async () => {
    await sut().listFailures({ ...baseFilters, domain: 'querobombinhas' })

    expect(domainFindManyMock.mock.calls[0]![0]).toMatchObject({
      where: { name: { contains: 'querobombinhas' } },
    })
    const [args] = findManyMock.mock.calls[0]! as [Record<string, unknown>]
    expect(args).toMatchObject({ where: { domainId: { in: ['domain-1'] } } })
  })

  /** `acme` não pode trazer `acme-filial`, como o filtro por trecho do nome traria. */
  it('filtro por domainId consulta o portal exato, sem resolver por nome', async () => {
    await sut().listFailures({ ...baseFilters, domainId: 'domain-1' })

    // O `findMany` de domínios que sobra é a busca do nome para exibir, não o filtro.
    for (const [query] of domainFindManyMock.mock.calls as [
      { where: Record<string, unknown> },
    ][]) {
      expect(query.where).not.toHaveProperty('name')
    }
    const [args] = findManyMock.mock.calls[0]! as [Record<string, unknown>]
    expect(args).toMatchObject({ where: { domainId: { in: ['domain-1'] } } })
  })

  it('com nome e domainId juntos vale a interseção', async () => {
    await sut().listFailures({
      ...baseFilters,
      domain: 'querobombinhas',
      domainId: 'domain-1',
    })

    const [args] = findManyMock.mock.calls[0]! as [Record<string, unknown>]
    expect(args).toMatchObject({ where: { domainId: { in: ['domain-1'] } } })
  })

  it('nome e domainId que não coincidem devolvem vazio sem consultar a outbox', async () => {
    const result = await sut().listFailures({
      ...baseFilters,
      domain: 'querobombinhas',
      domainId: 'outro-portal',
    })

    expect(result).toEqual({ items: [], total: 0 })
    expect(findManyMock).not.toHaveBeenCalled()
  })

  it('portal sem correspondência devolve vazio sem consultar a outbox', async () => {
    domainFindManyMock.mockResolvedValueOnce([])

    const result = await sut().listFailures({ ...baseFilters, domain: 'nada' })

    expect(result).toEqual({ items: [], total: 0 })
    expect(findManyMock).not.toHaveBeenCalled()
  })

  /**
   * `retencao-falhas`: o expurgo só toca em `FAILED`/`UNKNOWN`. Entregue, pendente ou em
   * envio nunca saem, por mais antigos que sejam.
   */
  describe('expurgo por retenção', () => {
    const cutoff = new Date('2026-11-06T00:00:00Z')

    beforeEach(() => deleteManyMock.mockClear())

    it('seleciona só FAILED/UNKNOWN criados e atualizados antes do corte', async () => {
      findManyMock.mockResolvedValue([{ id: 'a' }, { id: 'b' }])
      deleteManyMock.mockResolvedValue({ count: 2 })

      const count = await sut().deleteExpiredFailuresBatch(cutoff, 500)

      expect(count).toBe(2)
      expect(findManyMock.mock.calls[0]![0]).toMatchObject({
        where: {
          status: { in: ['FAILED', 'UNKNOWN'] },
          createdAt: { lt: cutoff },
          updatedAt: { lt: cutoff },
        },
        take: 500,
      })
    })

    /** Rastreada (widget/robôs, sem SMS) fica 90 dias: o expurgo de 7 dias a poupa. */
    it('poupa as rastreadas: nega origem rastreada sem smsMessageId', async () => {
      findManyMock.mockResolvedValue([])

      await sut().deleteExpiredFailuresBatch(cutoff, 500)

      expect(findManyMock.mock.calls[0]![0]).toMatchObject({
        where: {
          NOT: expect.arrayContaining([
            {
              origin: { in: [...TRACKED_SEND_ORIGINS] },
              smsMessageId: null,
            },
          ]) as unknown,
        },
      })
    })

    /** Campanha com lote fica 90 dias para a aba Campanhas; sem lote segue em 7. */
    it('poupa a campanha com lote, e só ela: sem lote continua no expurgo', async () => {
      findManyMock.mockResolvedValue([])

      await sut().deleteExpiredFailuresBatch(cutoff, 500)

      const [args] = findManyMock.mock.calls[0]! as [
        { where: { NOT: Record<string, unknown>[] } },
      ]
      expect(args.where.NOT).toContainEqual({
        smsMessageId: { not: null },
        campaignBatchId: { not: null },
      })
      expect(args.where.NOT).toHaveLength(2)
    })

    it('nunca seleciona entregue, pendente nem em envio', async () => {
      findManyMock.mockResolvedValue([])

      await sut().deleteExpiredFailuresBatch(cutoff, 500)

      const [args] = findManyMock.mock.calls[0]! as [
        { where: { status: { in: string[] } } },
      ]
      expect(args.where.status.in).toEqual(['FAILED', 'UNKNOWN'])
      expect(args.where.status.in).not.toContain('SENT')
      expect(args.where.status.in).not.toContain('PENDING')
      expect(args.where.status.in).not.toContain('SENDING')
    })

    /** Entre o select e o delete a intenção pode ter sido reprocessada. */
    it('o delete reconfirma o status dos ids selecionados', async () => {
      findManyMock.mockResolvedValue([{ id: 'a' }])
      deleteManyMock.mockResolvedValue({ count: 0 })

      await sut().deleteExpiredFailuresBatch(cutoff, 500)

      expect(deleteManyMock).toHaveBeenCalledWith({
        where: { id: { in: ['a'] }, status: { in: ['FAILED', 'UNKNOWN'] } },
      })
    })

    it('sem vencidos não apaga nada', async () => {
      findManyMock.mockResolvedValue([])

      expect(await sut().deleteExpiredFailuresBatch(cutoff, 500)).toBe(0)
      expect(deleteManyMock).not.toHaveBeenCalled()
    })
  })

  describe('histórico de envios rastreados', () => {
    const cutoff = new Date('2026-08-15T00:00:00Z')

    beforeEach(() => {
      deleteManyMock.mockClear()
      findManyMock.mockReset()
    })

    it('seleciona rastreadas (sem SMS) e campanha com lote em SENT/FAILED/UNKNOWN antes do corte', async () => {
      findManyMock.mockResolvedValue([{ id: 'a' }, { id: 'b' }])
      deleteManyMock.mockResolvedValue({ count: 2 })

      const count = await sut().deleteExpiredSendHistoryBatch(cutoff, 500)

      expect(count).toBe(2)
      expect(findManyMock.mock.calls[0]![0]).toMatchObject({
        where: {
          status: { in: ['SENT', 'FAILED', 'UNKNOWN'] },
          OR: [
            { origin: { in: [...TRACKED_SEND_ORIGINS] }, smsMessageId: null },
            { smsMessageId: { not: null }, campaignBatchId: { not: null } },
          ],
          createdAt: { lt: cutoff },
          updatedAt: { lt: cutoff },
        },
        take: 500,
      })
    })

    it('nunca seleciona pendente nem em envio', async () => {
      findManyMock.mockResolvedValue([])

      await sut().deleteExpiredSendHistoryBatch(cutoff, 500)

      const [args] = findManyMock.mock.calls[0]! as [
        { where: { status: { in: string[] } } },
      ]
      expect(args.where.status.in).not.toContain('PENDING')
      expect(args.where.status.in).not.toContain('SENDING')
    })

    it('o delete reconfirma o status dos ids selecionados', async () => {
      findManyMock.mockResolvedValue([{ id: 'a' }])
      deleteManyMock.mockResolvedValue({ count: 1 })

      await sut().deleteExpiredSendHistoryBatch(cutoff, 500)

      expect(deleteManyMock).toHaveBeenCalledWith({
        where: {
          id: { in: ['a'] },
          status: { in: ['SENT', 'FAILED', 'UNKNOWN'] },
          updatedAt: { lt: cutoff },
        },
      })
    })

    it('sem vencidos não apaga nada', async () => {
      findManyMock.mockResolvedValue([])

      expect(await sut().deleteExpiredSendHistoryBatch(cutoff, 500)).toBe(0)
      expect(deleteManyMock).not.toHaveBeenCalled()
    })
  })

  describe('deleteSentOlderThan', () => {
    it('apaga só SENT antigas e poupa as rastreadas', async () => {
      deleteManyMock.mockClear()
      deleteManyMock.mockResolvedValue({ count: 4 })
      const cutoff = new Date('2026-10-01T00:00:00Z')

      expect(await sut().deleteSentOlderThan(cutoff)).toBe(4)

      expect(deleteManyMock).toHaveBeenCalledWith({
        where: {
          status: 'SENT',
          createdAt: { lt: cutoff },
          NOT: {
            origin: { in: [...TRACKED_SEND_ORIGINS] },
            smsMessageId: null,
          },
        },
      })
    })
  })

  it('detalhe traz o portal e o e-mail de quem reprocessou', async () => {
    findUniqueMock.mockResolvedValue(
      dbRow({
        status: 'PENDING',
        reprocessCount: 1,
        lastReprocessedBy: 'user-1',
      }),
    )
    portalUserFindUniqueMock.mockResolvedValue({
      email: 'suporte@crmthink.com',
    })

    const detail = await sut().findFailureDetail('outbox-1')

    expect(detail).toMatchObject({
      domainName: 'querobombinhas.bitrix24.com.br',
      reprocessCount: 1,
      lastReprocessedByEmail: 'suporte@crmthink.com',
    })
  })

  it('reprocessar é condicional: só FAILED sem marca de entrega volta para PENDING', async () => {
    updateManyMock.mockResolvedValue({ count: 1 })

    const ok = await sut().requeueForReprocess('outbox-1', {
      portalUserId: 'user-1',
      allowUnknown: false,
    })

    expect(ok).toBe(true)
    const [args] = updateManyMock.mock.calls[0]! as [Record<string, unknown>]
    expect(args).toMatchObject({
      where: {
        id: 'outbox-1',
        providerMessageId: null,
        status: { in: ['FAILED'] },
      },
      data: {
        status: 'PENDING',
        queueSeq: null,
        cadenceWaitUntil: null,
        timelineNotifiedAt: null,
        reprocessCount: { increment: 1 },
        lastReprocessedBy: 'user-1',
      },
    })
    expect((args.data as Record<string, unknown>).lastError).toBeUndefined()
  })

  it('UNKNOWN entra no filtro só com allowUnknown', async () => {
    updateManyMock.mockResolvedValue({ count: 1 })

    await sut().requeueForReprocess('outbox-1', {
      portalUserId: 'user-1',
      allowUnknown: true,
    })

    const [args] = updateManyMock.mock.calls[0]! as [
      { where: Record<string, unknown> },
    ]
    expect(args.where.status).toEqual({ in: ['FAILED', 'UNKNOWN'] })
  })

  it('row que já saiu de FAILED (SENT, PENDING, com marca de entrega) é conflito', async () => {
    updateManyMock.mockResolvedValue({ count: 0 })

    await expect(
      sut().requeueForReprocess('outbox-1', {
        portalUserId: 'user-1',
        allowUnknown: false,
      }),
    ).resolves.toBe(false)
  })
})

describe('PrismaWidgetOutboxRepository — recusa e aviso de envio', () => {
  const at = new Date('2026-11-27T12:00:00.000Z')

  beforeEach(() => {
    createMock.mockReset().mockResolvedValue(dbRow())
    findManyMock.mockReset().mockResolvedValue([])
    updateManyMock.mockReset().mockResolvedValue({ count: 1 })
  })

  it('grava a recusa só em row ainda não recusada', async () => {
    const won = await sut().markRejected('outbox-1', {
      code: '131026',
      reason: 'Número sem WhatsApp',
      at,
    })

    expect(won).toBe(true)
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { id: 'outbox-1', rejectedAt: null },
      data: {
        rejectedAt: at,
        failureCode: '131026',
        failureReason: 'Número sem WhatsApp',
      },
    })
  })

  it('devolve false quando a recusa já estava gravada', async () => {
    updateManyMock.mockResolvedValue({ count: 0 })

    await expect(
      sut().markRejected('outbox-1', { code: null, reason: 'x', at }),
    ).resolves.toBe(false)
  })

  it('limita o tamanho do motivo gravado', async () => {
    await sut().markRejected('outbox-1', {
      code: null,
      reason: 'a'.repeat(3000),
      at,
    })

    const { data } = updateManyMock.mock.calls[0]?.[0] as {
      data: { failureReason: string }
    }
    expect(data.failureReason).toHaveLength(2000)
  })

  it('grava a entrega só em row ainda sem ela', async () => {
    const won = await sut().markDelivered('outbox-1', at)

    expect(won).toBe(true)
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { id: 'outbox-1', deliveredAt: null },
      data: { deliveredAt: at },
    })
  })

  it('devolve false quando a entrega já estava gravada', async () => {
    updateManyMock.mockResolvedValue({ count: 0 })

    await expect(sut().markDelivered('outbox-1', at)).resolves.toBe(false)
  })

  it('grava a leitura só em row ainda sem ela', async () => {
    const won = await sut().markRead('outbox-1', at)

    expect(won).toBe(true)
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { id: 'outbox-1', readAt: null },
      data: { readAt: at },
    })
  })

  it('devolve false quando a leitura já estava gravada', async () => {
    updateManyMock.mockResolvedValue({ count: 0 })

    await expect(sut().markRead('outbox-1', at)).resolves.toBe(false)
  })

  it('liga o grupo inteiro ao aviso, sem trocar o de quem já tem', async () => {
    await sut().linkSendNotice(
      { rowId: 'outbox-1', dispatchGroupId: 'group-1' },
      'notice-1',
    )

    expect(updateManyMock).toHaveBeenCalledWith({
      where: { dispatchGroupId: 'group-1', sendNoticeId: null },
      data: { sendNoticeId: 'notice-1' },
    })
  })

  it('liga só a própria row quando o envio não tem grupo', async () => {
    await sut().linkSendNotice(
      { rowId: 'outbox-1', dispatchGroupId: null },
      'notice-1',
    )

    expect(updateManyMock).toHaveBeenCalledWith({
      where: { id: 'outbox-1', sendNoticeId: null },
      data: { sendNoticeId: 'notice-1' },
    })
  })

  it('lista as partes do aviso por partIndex e depois por criação', async () => {
    const recusada = {
      sendNoticeId: 'notice-1',
      rejectedAt: at,
      failureCode: '131026',
      failureReason: 'Número sem WhatsApp',
    }
    findManyMock.mockResolvedValue([dbRow(recusada)])

    const rows = await sut().findBySendNotice('notice-1')

    expect(findManyMock).toHaveBeenCalledWith({
      where: { sendNoticeId: 'notice-1' },
      orderBy: [{ partIndex: 'asc' }, { createdAt: 'asc' }],
    })
    expect(rows[0]).toMatchObject(recusada)
  })

  it('grava o aviso já na criação da intenção', async () => {
    await sut().create({ ...input, sendNoticeId: 'notice-1' })

    expect(createData().sendNoticeId).toBe('notice-1')
  })
})
