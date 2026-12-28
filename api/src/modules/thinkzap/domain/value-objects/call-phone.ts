import { normalizePhoneNumber } from '@/shared/helpers/normalize-phone-number'

/**
 * Formas em que o mesmo celular pode estar no CRM, com o nono dígito primeiro.
 *
 * O WhatsApp entrega o número muitas vezes sem o nono dígito, e o Bitrix não casa
 * as duas formas: no protótipo (23/12/2026) cada uma caiu num contato diferente.
 */
export function callPhoneVariants(raw: string): string[] {
  const digits = raw.split('@')[0]!.replace(/\D/g, '')
  const full = normalizePhoneNumber(`+${digits}`)
  const mobile = full.match(/^55(\d{2})9([6-9]\d{7})$/)

  return mobile ? [`+${full}`, `+55${mobile[1]}${mobile[2]}`] : [`+${full}`]
}

const LINE_PREFIX = 'THINKZAP-'

/** `LINE_NUMBER` da linha externa no Bitrix; é ele que volta no evento do clique. */
export function externalLineNumber(subscriptionItemId: string): string {
  return `${LINE_PREFIX}${subscriptionItemId}`
}

/** `null` = o número de saída não é de uma linha do ThinkZap. */
export function subscriptionItemIdFromLineNumber(
  lineNumber: string,
): string | null {
  if (!lineNumber.startsWith(LINE_PREFIX)) return null
  return lineNumber.slice(LINE_PREFIX.length) || null
}
