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

export {
  premiumAllowed,
  type PremiumAccess,
} from '@/shared/platform/premium-access'
