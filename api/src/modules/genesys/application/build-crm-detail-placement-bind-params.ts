import { env } from '@/config/env'

/** Lead entra junto: conversa sem match cria Lead, que precisa do mesmo leitor. */
export const GENESYS_CRM_DETAIL_PLACEMENTS = [
  'CRM_CONTACT_DETAIL_TAB',
  'CRM_COMPANY_DETAIL_TAB',
  'CRM_DEAL_DETAIL_TAB',
  'CRM_LEAD_DETAIL_TAB',
] as const

export type GenesysPlacementBindParams = {
  PLACEMENT: (typeof GENESYS_CRM_DETAIL_PLACEMENTS)[number]
  HANDLER: string
  TITLE: string
  LANG_ALL: Record<string, { TITLE: string }>
}

export type GenesysTab = { name: string; url: string }

/** Botão acima da timeline, nos mesmos tipos de card das abas. */
export const GENESYS_CRM_ACTIVITY_PLACEMENTS = [
  'CRM_CONTACT_DETAIL_ACTIVITY',
  'CRM_COMPANY_DETAIL_ACTIVITY',
  'CRM_DEAL_DETAIL_ACTIVITY',
  'CRM_LEAD_DETAIL_ACTIVITY',
] as const

/**
 * Interface nativa: o Bitrix desenha o formulário na barra da timeline. Sem ela,
 * a página abre num slider por cima do card inteiro (visto na POC).
 */
export function buildGenesysActivityButtonBindParams(tab: GenesysTab) {
  return GENESYS_CRM_ACTIVITY_PLACEMENTS.map(placement => ({
    PLACEMENT: placement,
    HANDLER: tab.url,
    TITLE: tab.name,
    OPTIONS: { useBuiltInInterface: 'Y' },
    LANG_ALL: {
      pt: { TITLE: tab.name },
      en: { TITLE: tab.name },
      es: { TITLE: tab.name },
    },
  }))
}

/** Ligação sempre; WhatsApp só quando o ambiente tem a URL da aba. */
export function genesysTabs(): [GenesysTab, ...GenesysTab[]] {
  const tabs: [GenesysTab, ...GenesysTab[]] = [env.genesys.placement]
  if (env.genesys.whatsappPlacement.url)
    tabs.push(env.genesys.whatsappPlacement)
  return tabs
}

export function buildGenesysCrmDetailPlacementBindParams(
  tab: GenesysTab = env.genesys.placement,
): GenesysPlacementBindParams[] {
  return GENESYS_CRM_DETAIL_PLACEMENTS.map(placement => ({
    PLACEMENT: placement,
    HANDLER: tab.url,
    TITLE: tab.name,
    LANG_ALL: {
      pt: { TITLE: tab.name },
      en: { TITLE: tab.name },
      es: { TITLE: tab.name },
    },
  }))
}
