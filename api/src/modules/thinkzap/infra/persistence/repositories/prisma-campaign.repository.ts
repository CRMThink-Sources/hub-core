import { prisma } from '@/config/prisma'
import { Prisma } from '@/prisma/client'
import type {
  CampaignListFilters,
  CampaignRecipientFilters,
  CampaignRecipientStatus,
} from '@/modules/thinkzap/domain/campaign-list-filters'
import {
  SEND_HISTORY_MAX_DAYS,
  sendHistoryFloor,
} from '@/modules/thinkzap/domain/send-list-filters'
import {
  mapRow,
  type WidgetOutboxRecord,
} from '@/modules/thinkzap/infra/persistence/repositories/prisma-widget-outbox.repository'

/**
 * De quem é a consulta. Vem do token, nunca da query string; a aba é só do
 * administrador, então não há filtro por remetente (a campanha não tem operador).
 */
export type CampaignScope = {
  domainId: string
  appCode: string
}

/**
 * Quantos destinatários há em cada estado. Os estados são **exclusivos**: `sent` é só
 * o aceito pelo provedor sem confirmação, `delivered` só o entregue não lido. Quem
 * apresenta soma o que precisa (Enviados = sent + delivered + read; Entregues =
 * delivered + read).
 */
export type CampaignCounts = {
  total: number
  waiting: number
  sent: number
  delivered: number
  read: number
  failed: number
  unknown: number
}

export type CampaignBatchSummary = {
  batchId: string
  startedAt: Date
  lastAt: Date
  /** `CODE` do sender: a linha e, no oficial, o template. */
  smsSenderCode: string | null
  subscriptionItemId: string
  counts: CampaignCounts
}

export type CampaignBatchPage = { items: CampaignBatchSummary[]; total: number }

export type CampaignFailureReason = {
  /** Código da Meta; `null` quando a falha não veio de uma recusa do provedor. */
  code: string | null
  /** Texto gravado na recusa (o caso de uso o traduz). */
  reason: string | null
  count: number
}

export type CampaignRecipientPage = {
  items: WidgetOutboxRecord[]
  total: number
}

const TABLE = Prisma.raw('core_thinkerszap_widget_outbox')

/**
 * Falha de um destinatário: espelha `isFailed` de `send-notice.ts` e `FAILED_PART` de
 * `prisma-send-list.repository.ts` (a recusa sem entrega ou leitura confirmada).
 */
const FAILED_ROW = Prisma.sql`(o.status = 'FAILED' OR (o.rejected_at IS NOT NULL AND o.delivered_at IS NULL AND o.read_at IS NULL))`

/**
 * O estado de **um** destinatário (a campanha é uma row por destinatário, sem partes).
 *
 * ATENÇÃO: é o `CASE` de `recipientStateCase` da aba Envios reduzido a uma row, na
 * mesma precedência (falha > sem confirmação > na fila > lido > entregue > enviado), e
 * é cópia de `summarize` em `domain/send-notice.ts`. Mudou lá, mude aqui junto. Equivalência
 * a conferir em staging com dados reais.
 */
const ROW_STATE = Prisma.sql`CASE
  WHEN ${FAILED_ROW} THEN 'FAILED'
  WHEN o.status = 'UNKNOWN' THEN 'UNKNOWN'
  WHEN o.status IN ('PENDING', 'SENDING') THEN 'WAITING'
  WHEN o.read_at IS NOT NULL THEN 'READ'
  WHEN o.delivered_at IS NOT NULL THEN 'DELIVERED'
  ELSE 'SENT'
END`

const countState = (state: CampaignRecipientStatus) =>
  Prisma.sql`SUM(CASE WHEN ${ROW_STATE} = ${state} THEN 1 ELSE 0 END)`

type BatchRow = {
  batchId: string
  startedAt: Date | string
  lastAt: Date | string
  senderCode: string | null
  subscriptionItemId: string
  total: bigint | number | string
  waiting: bigint | number | string | null
  sent: bigint | number | string | null
  delivered: bigint | number | string | null
  read: bigint | number | string | null
  failed: bigint | number | string | null
  unknown: bigint | number | string | null
}

type CountRow = { total: bigint | number | string }

type ReasonRow = {
  code: string | null
  reason: string | null
  count: bigint | number | string
}

type IdRow = { id: string }

const num = (value: bigint | number | string | null | undefined): number =>
  Number(value ?? 0)

const toBatch = (row: BatchRow): CampaignBatchSummary => ({
  batchId: row.batchId,
  startedAt: new Date(row.startedAt),
  lastAt: new Date(row.lastAt),
  smsSenderCode: row.senderCode,
  subscriptionItemId: row.subscriptionItemId,
  counts: {
    total: num(row.total),
    waiting: num(row.waiting),
    sent: num(row.sent),
    delivered: num(row.delivered),
    read: num(row.read),
    failed: num(row.failed),
    unknown: num(row.unknown),
  },
})

/** Só dígitos, de novo: o repositório não confia no chamador (`%` e `_` virariam curinga). */
function digitsOf(value: string | null | undefined): string | null {
  const digits = (value ?? '').replace(/\D/g, '')
  return digits === '' ? null : digits
}

/**
 * O `WHERE` das rows que a aba pode mostrar: da instalação, de campanha **com lote** e
 * dentro da retenção. Tem gêmeo em `visibleWhere` (cliente Prisma); mude os dois juntos.
 */
function visibleSql(
  scope: CampaignScope,
  floor: Date,
  extra: Prisma.Sql[] = [],
): Prisma.Sql {
  return Prisma.join(
    [
      Prisma.sql`o.domain_id = ${scope.domainId}`,
      Prisma.sql`o.app_code = ${scope.appCode}`,
      Prisma.sql`o.sms_message_id IS NOT NULL`,
      Prisma.sql`o.campaign_batch_id IS NOT NULL`,
      Prisma.sql`o.created_at >= ${floor}`,
      ...extra,
    ],
    ' AND ',
  )
}

/** Gêmeo de `visibleSql` no cliente Prisma. */
function visibleWhere(
  scope: CampaignScope,
  floor: Date,
): Prisma.ThinkzapWidgetOutboxWhereInput {
  return {
    domainId: scope.domainId,
    appCode: scope.appCode,
    smsMessageId: { not: null },
    campaignBatchId: { not: null },
    createdAt: { gte: floor },
  }
}

const BATCH_COLUMNS = Prisma.sql`o.campaign_batch_id AS batchId,
  MIN(o.created_at) AS startedAt,
  MAX(o.created_at) AS lastAt,
  MAX(o.sms_sender_code) AS senderCode,
  MAX(o.subscription_item_id) AS subscriptionItemId,
  COUNT(*) AS total,
  ${countState('WAITING')} AS waiting,
  ${countState('SENT')} AS sent,
  ${countState('DELIVERED')} AS delivered,
  ${countState('READ')} AS \`read\`,
  ${countState('FAILED')} AS failed,
  ${countState('UNKNOWN')} AS \`unknown\``

/**
 * Leitura da aba Campanhas sobre o outbox.
 *
 * Uma campanha é o conjunto de rows com o mesmo `campaign_batch_id`, e cada row é um
 * destinatário. Agrupa com `GROUP BY` e somas condicionais, sem função de janela
 * (a versão do MariaDB de produção não está confirmada). Todo SQL é parametrizado;
 * nenhum valor do usuário é interpolado.
 */
export class PrismaCampaignRepository {
  constructor(
    private readonly now: () => Date = () => new Date(),
    /** `effectiveSendHistoryDays(env.thinkzapSendHistoryDays)`, injetado pelo wiring. */
    private readonly historyDays: number = SEND_HISTORY_MAX_DAYS,
  ) {}

  private floor(): Date {
    return sendHistoryFloor(this.now(), this.historyDays)
  }

  /**
   * As campanhas **iniciadas** no período (o primeiro destinatário cai entre `from` e
   * `to`), da mais recente para a mais antiga. O período filtra a campanha, não as rows:
   * uma campanha que começou ontem e termina hoje não pode aparecer com a contagem
   * cortada pela meia-noite.
   */
  async listBatches(
    filters: CampaignListFilters,
    scope: CampaignScope,
  ): Promise<CampaignBatchPage> {
    const floor = this.floor()
    const from = filters.from > floor ? filters.from : floor
    const where = visibleSql(
      scope,
      floor,
      filters.subscriptionItemId
        ? [Prisma.sql`o.subscription_item_id = ${filters.subscriptionItemId}`]
        : [],
    )
    const having = Prisma.sql`HAVING MIN(o.created_at) >= ${from} AND MIN(o.created_at) <= ${filters.to}`
    const offset = (filters.page - 1) * filters.limit

    const pageQuery = Prisma.sql`SELECT ${BATCH_COLUMNS}
FROM ${TABLE} o
WHERE ${where}
GROUP BY o.campaign_batch_id
${having}
ORDER BY startedAt DESC, batchId DESC
LIMIT ${filters.limit} OFFSET ${offset}`

    const countQuery = Prisma.sql`SELECT COUNT(*) AS total FROM (
  SELECT 1 AS one
  FROM ${TABLE} o
  WHERE ${where}
  GROUP BY o.campaign_batch_id
  ${having}
) g`

    const [rows, counted] = await Promise.all([
      prisma.$queryRaw<BatchRow[]>(pageQuery),
      prisma.$queryRaw<CountRow[]>(countQuery),
    ])

    return {
      items: rows.map(toBatch),
      total: num(counted[0]?.total),
    }
  }

  /** Uma campanha pelo id; `null` para inexistente, de outra instalação ou vencida. */
  async findBatch(
    batchId: string,
    scope: CampaignScope,
  ): Promise<CampaignBatchSummary | null> {
    const where = visibleSql(scope, this.floor(), [
      Prisma.sql`o.campaign_batch_id = ${batchId}`,
    ])

    const rows = await prisma.$queryRaw<BatchRow[]>(
      Prisma.sql`SELECT ${BATCH_COLUMNS}
FROM ${TABLE} o
WHERE ${where}
GROUP BY o.campaign_batch_id`,
    )

    const row = rows[0]
    return row ? toBatch(row) : null
  }

  /** Os motivos de falha da campanha, do mais frequente ao menos frequente. */
  async listFailureReasons(
    batchId: string,
    scope: CampaignScope,
  ): Promise<CampaignFailureReason[]> {
    const where = visibleSql(scope, this.floor(), [
      Prisma.sql`o.campaign_batch_id = ${batchId}`,
      FAILED_ROW,
    ])

    const rows = await prisma.$queryRaw<ReasonRow[]>(
      Prisma.sql`SELECT o.failure_code AS code,
  MAX(o.failure_reason) AS reason,
  COUNT(*) AS count
FROM ${TABLE} o
WHERE ${where}
GROUP BY o.failure_code
ORDER BY count DESC, code ASC`,
    )

    return rows.map(row => ({
      code: row.code,
      reason: row.reason,
      count: num(row.count),
    }))
  }

  /**
   * Os destinatários de uma campanha, do mais recente para o mais antigo. Lote de outra
   * instalação ou vencido devolve página vazia, igual a lote inexistente.
   */
  async listRecipients(
    batchId: string,
    filters: CampaignRecipientFilters,
    scope: CampaignScope,
  ): Promise<CampaignRecipientPage> {
    const floor = this.floor()
    const extra: Prisma.Sql[] = [Prisma.sql`o.campaign_batch_id = ${batchId}`]
    const destination = digitsOf(filters.destination)
    if (destination) {
      extra.push(Prisma.sql`o.destination LIKE ${`%${destination}%`}`)
    }
    if (filters.status) {
      extra.push(Prisma.sql`${ROW_STATE} = ${filters.status}`)
    }
    const where = visibleSql(scope, floor, extra)
    const offset = (filters.page - 1) * filters.limit

    const [ids, counted] = await Promise.all([
      prisma.$queryRaw<IdRow[]>(
        Prisma.sql`SELECT o.id AS id
FROM ${TABLE} o
WHERE ${where}
ORDER BY o.created_at DESC, o.id DESC
LIMIT ${filters.limit} OFFSET ${offset}`,
      ),
      prisma.$queryRaw<CountRow[]>(
        Prisma.sql`SELECT COUNT(*) AS total FROM ${TABLE} o WHERE ${where}`,
      ),
    ])
    const total = num(counted[0]?.total)
    if (ids.length === 0) return { items: [], total }

    const rows = await prisma.thinkzapWidgetOutbox.findMany({
      where: {
        AND: [
          visibleWhere(scope, floor),
          { campaignBatchId: batchId },
          { id: { in: ids.map(row => row.id) } },
        ],
      },
    })

    // A ordem é a do SQL; row que a retenção apagou entre as duas leituras some.
    const byId = new Map(rows.map(row => [row.id, mapRow(row)]))
    const items = ids.flatMap(({ id }) => {
      const record = byId.get(id)
      return record ? [record] : []
    })

    return { items, total }
  }

  /** Linhas com campanha dentro da retenção, para as opções do filtro. */
  async listLineIds(scope: CampaignScope): Promise<string[]> {
    const rows = await prisma.thinkzapWidgetOutbox.groupBy({
      by: ['subscriptionItemId'],
      where: visibleWhere(scope, this.floor()),
      orderBy: { subscriptionItemId: 'asc' },
    })
    return rows.map(row => row.subscriptionItemId)
  }
}
