import {
  endOfLocalDay,
  parseLocalDay,
  SEND_MAX_PAGE,
  SEND_PERIOD_PRESETS,
  startOfLocalDay,
  type SendPeriod,
} from './send-filters'
import { isSendStatus, type SendStatus } from './send-status'

/**
 * Filtros da aba Campanhas (lista e detalhe), lidos e escritos na URL.
 *
 * Mesmo desenho de `send-filters.ts`: a URL é entrada do usuário (link colado, voltar do
 * navegador), então qualquer valor inválido volta ao padrão em vez de quebrar a tela ou
 * chegar à API para virar 400; e só se escreve o que difere do padrão, para o round trip
 * com a leitura ser exato.
 */

/** Campanha é menos frequente que envio de widget: o padrão é um mês. */
export const CAMPAIGN_DEFAULT_PERIOD_DAYS = 30

/** Estados de um destinatário de campanha. Sem `PARTIAL`: é uma mensagem por contato. */
export const CAMPAIGN_RECIPIENT_STATUSES = [
  'WAITING',
  'SENT',
  'DELIVERED',
  'READ',
  'FAILED',
  'UNKNOWN',
] as const satisfies readonly SendStatus[]

export type CampaignRecipientStatus =
  (typeof CAMPAIGN_RECIPIENT_STATUSES)[number]

export function isCampaignRecipientStatus(
  value: unknown,
): value is CampaignRecipientStatus {
  return (
    isSendStatus(value) &&
    (CAMPAIGN_RECIPIENT_STATUSES as readonly string[]).includes(value)
  )
}

/** Aceita `URLSearchParams` ou o `ReadonlyURLSearchParams` do Next. */
type SearchParamsLike = { get(name: string): string | null }

const MAX_TEXT_LENGTH = 191

function text(value: string | null): string | null {
  const trimmed = value?.trim() ?? ''
  if (!trimmed || trimmed.length > MAX_TEXT_LENGTH) return null
  return trimmed
}

function readPage(params: SearchParamsLike): number {
  const raw = params.get('page')
  const page = raw && /^\d+$/.test(raw) ? Number(raw) : 1
  return Number.isSafeInteger(page) && page >= 1 && page <= SEND_MAX_PAGE
    ? page
    : 1
}

// ---------------------------------------------------------------------------
// Lista de campanhas
// ---------------------------------------------------------------------------

export type CampaignFilters = {
  period: SendPeriod
  lineId: string | null
  page: number
}

const DEFAULT_PERIOD: SendPeriod = {
  kind: 'preset',
  days: CAMPAIGN_DEFAULT_PERIOD_DAYS as 30,
}

export const DEFAULT_CAMPAIGN_FILTERS: CampaignFilters = {
  period: DEFAULT_PERIOD,
  lineId: null,
  page: 1,
}

function readPeriod(params: SearchParamsLike): SendPeriod {
  const raw = params.get('period')
  if (raw === 'custom') {
    const from = params.get('from')
    const to = params.get('to')
    const fromDate = parseLocalDay(from)
    const toDate = parseLocalDay(to)
    if (from && to && fromDate && toDate && fromDate <= toDate) {
      return { kind: 'custom', from, to }
    }
    return DEFAULT_PERIOD
  }
  const days = Number(raw)
  const preset = SEND_PERIOD_PRESETS.find(p => p === days)
  return preset ? { kind: 'preset', days: preset } : DEFAULT_PERIOD
}

export function readCampaignFilters(params: SearchParamsLike): CampaignFilters {
  return {
    period: readPeriod(params),
    lineId: text(params.get('line')),
    page: readPage(params),
  }
}

export function writeCampaignFilters(filters: CampaignFilters): string {
  const params = new URLSearchParams()
  const { period } = filters
  if (period.kind === 'custom') {
    params.set('period', 'custom')
    params.set('from', period.from)
    params.set('to', period.to)
  } else if (period.days !== CAMPAIGN_DEFAULT_PERIOD_DAYS) {
    params.set('period', String(period.days))
  }
  if (filters.lineId) params.set('line', filters.lineId)
  if (filters.page > 1) params.set('page', String(filters.page))
  return params.toString()
}

/** Query aceita por `GET /thinkzap/campaigns` (instantes ISO com offset). */
export type CampaignListApiQuery = {
  from: string
  to: string
  line?: string
  page?: number
}

/**
 * Filtros -> parâmetros da API. `from` é o início do dia LOCAL e `to` o fim do dia
 * LOCAL, enviados como instante completo: a API leria `YYYY-MM-DD` como dia UTC e, no
 * Brasil (UTC-3), cortaria três horas do fim do dia. Preset de N dias = hoje e os N-1
 * anteriores.
 */
export function toCampaignApiQuery(
  filters: CampaignFilters,
  now: Date,
): CampaignListApiQuery {
  const { period } = filters
  let from: Date
  let to: Date
  if (period.kind === 'custom') {
    from = startOfLocalDay(parseLocalDay(period.from) ?? now)
    to = endOfLocalDay(parseLocalDay(period.to) ?? now)
  } else {
    const start = startOfLocalDay(now)
    start.setDate(start.getDate() - (period.days - 1))
    from = start
    to = endOfLocalDay(now)
  }
  const query: CampaignListApiQuery = {
    from: from.toISOString(),
    to: to.toISOString(),
  }
  if (filters.lineId) query.line = filters.lineId
  if (filters.page > 1) query.page = filters.page
  return query
}

// ---------------------------------------------------------------------------
// Destinatários de uma campanha
// ---------------------------------------------------------------------------

export type CampaignRecipientFilters = {
  status: CampaignRecipientStatus | null
  destination: string | null
  page: number
}

export const DEFAULT_CAMPAIGN_RECIPIENT_FILTERS: CampaignRecipientFilters = {
  status: null,
  destination: null,
  page: 1,
}

export function readCampaignRecipientFilters(
  params: SearchParamsLike,
): CampaignRecipientFilters {
  const status = params.get('status')
  return {
    status: isCampaignRecipientStatus(status) ? status : null,
    destination: text(params.get('destination')),
    page: readPage(params),
  }
}

export function writeCampaignRecipientFilters(
  filters: CampaignRecipientFilters,
): string {
  const params = new URLSearchParams()
  if (filters.status) params.set('status', filters.status)
  if (filters.destination) params.set('destination', filters.destination)
  if (filters.page > 1) params.set('page', String(filters.page))
  return params.toString()
}

/** Query aceita por `GET /thinkzap/campaigns/:id/recipients`. */
export type CampaignRecipientsApiQuery = {
  status?: CampaignRecipientStatus
  destination?: string
  page?: number
}

export function toCampaignRecipientsApiQuery(
  filters: CampaignRecipientFilters,
): CampaignRecipientsApiQuery {
  const query: CampaignRecipientsApiQuery = {}
  if (filters.status) query.status = filters.status
  if (filters.destination) query.destination = filters.destination
  if (filters.page > 1) query.page = filters.page
  return query
}
