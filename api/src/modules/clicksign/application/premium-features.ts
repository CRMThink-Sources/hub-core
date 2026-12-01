import type { VerifySettings } from './clicksign-settings.types'

/** Configurações da aba Extra: só no plano Premium. O resto do app é grátis. */
export const PREMIUM_VERIFY_KEYS = [
  'selfie_enabled',
  'facial_biometrics_enabled',
  'handwritten_enabled',
  'official_document_enabled',
  'rubrica',
  'icp_brasil_enabled',
  'registro_civil_enabled',
] as const satisfies readonly (keyof VerifySettings)[]

export function usesPremiumVerify(
  verify: VerifySettings | null | undefined,
): boolean {
  return PREMIUM_VERIFY_KEYS.some(key => verify?.[key] === true)
}

export function withoutPremiumVerify(
  verify: VerifySettings | null | undefined,
): VerifySettings {
  const result: VerifySettings = { ...(verify ?? {}) }
  for (const key of PREMIUM_VERIFY_KEYS) result[key] = false
  return result
}

/**
 * `null` = não deu para saber (platform fora, instalação sem vínculo ou app sem
 * integração configurada) e libera: cliente pagante não perde recurso por falha
 * nossa, e instalações de antes do corte seguem como hoje.
 */
export function premiumAllowed(subscriber: boolean | null): boolean {
  return subscriber !== false
}

/** Se a instalação pode usar os recursos Premium. */
export type PremiumAccess = (app: {
  appCodeId: string
  spaId?: string | null
}) => Promise<boolean>
