import { InvalidCampaignFilterError } from '@/modules/thinkzap/domain/errors/invalid-campaign-filter.error'
import {
  SEND_HISTORY_MAX_DAYS,
  SEND_LIST_MAX_LIMIT,
  SEND_LIST_MAX_PAGE,
  sendHistoryFloor,
} from '@/modules/thinkzap/domain/send-list-filters'
import type { RecipientState } from '@/modules/thinkzap/domain/send-notice'

/**
 * Filtros da aba Campanhas, normalizados antes de chegar ao repositório.
 *
 * Regra pura, no mesmo desenho de `normalizeSendListFilters`: recebe o `now` de fora,
 * limita o período à retenção (em vez de recusá-lo) e ajusta página e limite. Reusa o
 * piso e os tetos da aba Envios porque o prazo de guarda é o mesmo.
 */

/** Padrão de 30 dias: campanha é menos frequente que envio de widget. */
export const CAMPAIGN_LIST_DEFAULT_DAYS = 30
export const CAMPAIGN_LIST_DEFAULT_LIMIT = 20

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Estados de um destinatário de campanha. Sem `PARTIAL`: a campanha é uma row por
 * destinatário, e esse estado só existe para envio com várias partes.
 */
export const CAMPAIGN_RECIPIENT_STATUSES = [
  'WAITING',
  'SENT',
  'DELIVERED',
  'READ',
  'FAILED',
  'UNKNOWN',
] as const satisfies readonly RecipientState[]

export type CampaignRecipientStatus =
  (typeof CAMPAIGN_RECIPIENT_STATUSES)[number]

export type CampaignListFiltersInput = {
  from?: Date | string | null
  to?: Date | string | null
  /** Id do item de assinatura (a linha). */
  line?: string | null
  page?: number | null
  limit?: number | null
}

export type CampaignListFilters = {
  from: Date
  to: Date
  subscriptionItemId: string | null
  page: number
  limit: number
}

export type CampaignRecipientFiltersInput = {
  status?: string | null
  destination?: string | null
  page?: number | null
  limit?: number | null
}

export type CampaignRecipientFilters = {
  status: CampaignRecipientStatus | null
  /** Só dígitos: casa por trecho com a coluna `destination`, que é normalizada. */
  destination: string | null
  page: number
  limit: number
}

function toDate(
  value: Date | string | null | undefined,
  field: 'from' | 'to',
): Date | null {
  if (value === null || value === undefined || value === '') return null
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw new InvalidCampaignFilterError(field, String(value))
  }
  return date
}

function toText(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

function toFiniteInt(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null
  }
  return Math.floor(value)
}

function pageAndLimit(input: { page?: number | null; limit?: number | null }) {
  return {
    page: Math.min(
      SEND_LIST_MAX_PAGE,
      Math.max(1, toFiniteInt(input.page) ?? 1),
    ),
    limit: Math.min(
      SEND_LIST_MAX_LIMIT,
      Math.max(1, toFiniteInt(input.limit) ?? CAMPAIGN_LIST_DEFAULT_LIMIT),
    ),
  }
}

/**
 * Período acima da retenção é **limitado**, não recusado: o front pode pedir "tudo"
 * sem conhecer o prazo, e a resposta nunca traz campanha mais antiga que ele.
 */
export function normalizeCampaignListFilters(
  input: CampaignListFiltersInput,
  now: Date,
  historyDays: number = SEND_HISTORY_MAX_DAYS,
): CampaignListFilters {
  const requestedTo = toDate(input.to, 'to')
  const requestedFrom = toDate(input.from, 'from')

  // Futuro não tem campanha; limitar a `now` mantém o padrão contado de hoje.
  let to = requestedTo && requestedTo < now ? requestedTo : now
  let from =
    requestedFrom ??
    new Date(to.getTime() - CAMPAIGN_LIST_DEFAULT_DAYS * DAY_MS)

  // Datas trocadas na tela: o usuário quis o intervalo entre as duas.
  if (from > to) [from, to] = [to, from]

  const floor = sendHistoryFloor(now, historyDays)
  if (from < floor) from = floor
  // Período inteiro antes do prazo deixa a janela vazia, que é a resposta certa.

  return {
    from,
    to,
    subscriptionItemId: toText(input.line),
    ...pageAndLimit(input),
  }
}

export function normalizeCampaignRecipientFilters(
  input: CampaignRecipientFiltersInput,
): CampaignRecipientFilters {
  const rawStatus = toText(input.status)
  let status: CampaignRecipientStatus | null = null
  if (rawStatus !== null) {
    const upper = rawStatus.toUpperCase()
    if (!(CAMPAIGN_RECIPIENT_STATUSES as readonly string[]).includes(upper)) {
      throw new InvalidCampaignFilterError('status', rawStatus)
    }
    status = upper as CampaignRecipientStatus
  }

  const digits = (input.destination ?? '').replace(/\D/g, '')

  return {
    status,
    destination: digits === '' ? null : digits,
    ...pageAndLimit(input),
  }
}
