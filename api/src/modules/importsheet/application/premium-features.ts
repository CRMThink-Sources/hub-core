import type { EntityCode, ImportConfig } from '../domain/entities/import'

/**
 * Plano Premium do ImportSheet: agendamento automático, destinos SPA/Tarefas/Livefeed,
 * contato e empresa vinculados, reprocessar linhas e notificação de erro. O resto
 * (importar manualmente para Lead/Negócio/Contato/Empresa, de-para, identificador,
 * responsável por coluna e logs) é grátis.
 */
export const PREMIUM_ENTITY_CODES = [
  'SPA',
  'TASK',
  'FEED',
] as const satisfies readonly EntityCode[]

export type PremiumImportFeature = 'schedule' | 'entity' | 'linked'

type RunConfig = Pick<ImportConfig, 'target' | 'mappings'>

/** O que a execução usa do Premium, independente de quem disparou. */
export function premiumRunFeatures(config: RunConfig): PremiumImportFeature[] {
  const features: PremiumImportFeature[] = []
  if (
    (PREMIUM_ENTITY_CODES as readonly EntityCode[]).includes(
      config.target.entityCode,
    )
  ) {
    features.push('entity')
  }
  if (
    config.mappings.some(m => m.target === 'contact' || m.target === 'company')
  ) {
    features.push('linked')
  }
  return features
}

export function premiumImportFeatures(input: {
  scheduled: boolean
  config: RunConfig
}): PremiumImportFeature[] {
  return [
    ...(input.scheduled ? (['schedule'] as const) : []),
    ...premiumRunFeatures(input.config),
  ]
}

/** Acesso Premium a partir do id da instalação (`core_apps.id`), para o worker. */
export type PremiumAccessByAppId = (appId: string) => Promise<boolean>
