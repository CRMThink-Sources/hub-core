import {
  DEFAULT_CAMPAIGN_FILTERS,
  DEFAULT_CAMPAIGN_RECIPIENT_FILTERS,
  writeCampaignFilters,
  writeCampaignRecipientFilters,
  type CampaignFilters,
  type CampaignRecipientFilters,
} from '../../_lib/campaign-filters'

/** Chaves da query string que pertencem aos filtros da lista (`writeCampaignFilters`). */
export const CAMPAIGN_FILTER_PARAM_KEYS = [
  'period',
  'from',
  'to',
  'line',
  'page',
] as const

/** Chaves da query string que pertencem aos filtros dos destinatários. */
export const CAMPAIGN_RECIPIENT_PARAM_KEYS = [
  'status',
  'destination',
  'page',
] as const

/**
 * Troca só os parâmetros dos filtros na query string atual. Os demais ficam: dentro do
 * iframe do Bitrix a URL pode trazer `DOMAIN`, `member_id` e afins, que outras partes do
 * app leem de `window.location`; apagá-los ao filtrar quebraria quem depende deles.
 */
function mergeInto(
  currentSearch: string,
  ownKeys: readonly string[],
  own: string,
): string {
  const params = new URLSearchParams(currentSearch)
  for (const key of ownKeys) params.delete(key)
  new URLSearchParams(own).forEach((value, key) => params.set(key, value))
  return params.toString()
}

export function mergeCampaignFiltersIntoSearch(
  currentSearch: string,
  filters: CampaignFilters,
): string {
  return mergeInto(
    currentSearch,
    CAMPAIGN_FILTER_PARAM_KEYS,
    writeCampaignFilters(filters),
  )
}

export function mergeRecipientFiltersIntoSearch(
  currentSearch: string,
  filters: CampaignRecipientFilters,
): string {
  return mergeInto(
    currentSearch,
    CAMPAIGN_RECIPIENT_PARAM_KEYS,
    writeCampaignRecipientFilters(filters),
  )
}

/**
 * Mudar qualquer filtro volta para a página 1: a página 4 de um filtro não corresponde
 * a nada no filtro novo, e o total pode nem ter 4 páginas.
 */
export function withCampaignFilterChange(
  filters: CampaignFilters,
  patch: Partial<Omit<CampaignFilters, 'page'>>,
): CampaignFilters {
  return { ...filters, ...patch, page: 1 }
}

export function withRecipientFilterChange(
  filters: CampaignRecipientFilters,
  patch: Partial<Omit<CampaignRecipientFilters, 'page'>>,
): CampaignRecipientFilters {
  return { ...filters, ...patch, page: 1 }
}

export function clearedCampaignFilters(): CampaignFilters {
  return { ...DEFAULT_CAMPAIGN_FILTERS }
}

export function clearedRecipientFilters(): CampaignRecipientFilters {
  return { ...DEFAULT_CAMPAIGN_RECIPIENT_FILTERS }
}

/** Algum filtro difere do padrão (a página não conta: não é filtro). */
export function hasActiveCampaignFilters(filters: CampaignFilters): boolean {
  return writeCampaignFilters({ ...filters, page: 1 }) !== ''
}

export function hasActiveRecipientFilters(
  filters: CampaignRecipientFilters,
): boolean {
  return writeCampaignRecipientFilters({ ...filters, page: 1 }) !== ''
}

/** Caminho do detalhe de uma campanha. O id do lote vai escapado na URL. */
export function campaignHref(id: string): string {
  return `/thinkzap/campanhas/${encodeURIComponent(id)}`
}
