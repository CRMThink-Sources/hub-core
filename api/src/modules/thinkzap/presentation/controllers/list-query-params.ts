import { z } from 'zod'

/**
 * Leitura dos parâmetros de query das listas do ThinkZap (aba Envios e aba Campanhas):
 * datas com offset, inteiros com teto e texto curto. Num lugar só para as duas abas
 * aceitarem e recusarem exatamente os mesmos valores.
 */

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/
/** Instante completo: o offset (`Z` ou `±hh:mm`) é obrigatório, sem ele vale o fuso do servidor. */
const INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/

/**
 * O front manda o instante completo com offset (início e fim do dia local do
 * usuário). `YYYY-MM-DD` existe como alternativa e vale o dia inteiro em UTC:
 * `from` vira 00:00:00.000 e `to` vira 23:59:59.999. Sem isso o `to` de um seletor
 * de data cairia à meia-noite e a lista perderia o último dia escolhido. Qualquer
 * outra forma (`1`, `March 7`, horário sem offset) é inválida: o `Date` aceitaria
 * e interpretaria no fuso do servidor. Inválido devolve `Invalid Date`.
 */
export function toBoundary(value: string, edge: 'start' | 'end'): Date {
  const invalid = new Date(NaN)
  if (INSTANT.test(value)) return new Date(value)
  if (!DATE_ONLY.test(value)) return invalid
  const suffix = edge === 'start' ? 'T00:00:00.000Z' : 'T23:59:59.999Z'
  const date = new Date(value + suffix)
  // `2026-02-31` o JS aceita e empurra para março; `2026-13-01` nem isso.
  if (Number.isNaN(date.getTime()) || !date.toISOString().startsWith(value)) {
    return invalid
  }
  return date
}

export const dateParam = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .refine(value => !Number.isNaN(toBoundary(value, 'start').getTime()), {
    message:
      'Data inválida. Envie YYYY-MM-DD ou um instante ISO 8601 com offset (Z ou +hh:mm).',
  })

/** Só dígitos: `Number('1e3')` e `' '` passariam por coerção e escapariam do teto. */
export const intParam = (field: string, max: number) =>
  z
    .string()
    .regex(/^\d{1,9}$/, `${field} deve ser um inteiro positivo.`)
    .transform(Number)
    .pipe(
      z
        .number()
        .min(1, `${field} deve ser pelo menos 1.`)
        .max(max, `${field} deve ser no máximo ${max}.`),
    )

export const textParam = z.string().trim().max(200)
