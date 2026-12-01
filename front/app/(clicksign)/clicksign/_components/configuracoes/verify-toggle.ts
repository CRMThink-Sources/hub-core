import type { VerifySettings } from '../types'

// Na Clicksign, certificado digital e registro civil substituem o token e não
// combinam com nenhuma outra autenticação (imagens, manuscrita, nem entre si).
// A rubrica pode ficar junto.
const CERTIFICATE_KEYS = [
  'icp_brasil_enabled',
  'registro_civil_enabled',
] as const satisfies readonly (keyof VerifySettings)[]

const OTHER_AUTH_KEYS = [
  'selfie_enabled',
  'facial_biometrics_enabled',
  'official_document_enabled',
  'handwritten_enabled',
] as const satisfies readonly (keyof VerifySettings)[]

type Key = keyof VerifySettings

function isCertificate(key: Key): boolean {
  return (CERTIFICATE_KEYS as readonly Key[]).includes(key)
}

function isOtherAuth(key: Key): boolean {
  return (OTHER_AUTH_KEYS as readonly Key[]).includes(key)
}

/** Marca/desmarca uma opção desligando as que não podem ficar junto dela. */
export function toggleVerify(
  current: VerifySettings,
  key: Key,
  checked: boolean,
): VerifySettings {
  const next = { ...current, [key]: checked }
  if (!checked) return next

  if (isCertificate(key)) {
    for (const other of [...CERTIFICATE_KEYS, ...OTHER_AUTH_KEYS]) {
      if (other !== key) next[other] = false
    }
  } else if (isOtherAuth(key)) {
    for (const certificate of CERTIFICATE_KEYS) next[certificate] = false
  }
  return next
}
