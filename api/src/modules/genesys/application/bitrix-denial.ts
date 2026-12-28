import { isAxiosError } from 'axios'
import { isBitrixApiError } from '@/shared/infra/clients/bitrix-api.error'
import { genesysError } from '../errors/catalog'

/** Bitrix ocupado ou fora do ar: não diz nada sobre a permissão do usuário. */
const TRANSIENT_CODES = new Set([
  'QUERY_LIMIT_EXCEEDED',
  'OVERLOAD_LIMIT',
  'OPERATION_TIME_LIMIT',
  'INTERNAL_SERVER_ERROR',
  'ERROR_UNEXPECTED_ANSWER',
])

/**
 * Leitura com o token do usuário que falhou. Recusa do Bitrix vira "sem
 * acesso"; rede, limite e 5xx viram indisponível, para o agente tentar de novo
 * em vez de achar que perdeu permissão.
 */
export function cardReadError(
  err: unknown,
  deniedCode: 'genesys.card.not_visible' | 'genesys.recording.not_visible',
) {
  return genesysError(
    isBitrixDenial(err) ? deniedCode : 'genesys.bitrix.unavailable',
    err,
  )
}

export function isBitrixDenial(err: unknown): boolean {
  if (isBitrixApiError(err)) return !TRANSIENT_CODES.has(err.code.toUpperCase())

  // O CRM recusa com `error: ""` ("Access denied.", "Not found"), e o client
  // só vira BitrixApiError quando o código vem preenchido: sobra o 4xx do axios.
  const status = isAxiosError(err) ? err.response?.status : undefined
  return status !== undefined && status >= 400 && status < 500 && status !== 429
}
