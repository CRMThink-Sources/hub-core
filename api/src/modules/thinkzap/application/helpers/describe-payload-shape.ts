/**
 * Descreve só a **forma** de um valor (nomes de chave e tipos), nunca o conteúdo.
 *
 * Existe para descobrir, em staging, o que o Bitrix manda em `bindings` e `properties`
 * no disparo da campanha sem levar telefone nem texto de mensagem para o log. Valores
 * não entram em nenhum caso; chaves são cortadas e a profundidade é limitada, para um
 * payload inesperado não gerar um log gigante.
 */
export type PayloadShape =
  | string
  | { [key: string]: PayloadShape }
  | PayloadShape[]

const MAX_DEPTH = 3
const MAX_KEYS = 30
const MAX_KEY_LENGTH = 40

export function describePayloadShape(value: unknown, depth = 0): PayloadShape {
  if (value === null) return 'null'
  if (Array.isArray(value)) {
    if (depth >= MAX_DEPTH) return `array(${value.length})`
    const first: unknown = value[0]
    return first === undefined
      ? 'array(0)'
      : [describePayloadShape(first, depth + 1), `x${value.length}`]
  }
  if (typeof value === 'object') {
    if (depth >= MAX_DEPTH) return 'object'
    const shape: { [key: string]: PayloadShape } = {}
    for (const key of Object.keys(value).slice(0, MAX_KEYS)) {
      shape[key.slice(0, MAX_KEY_LENGTH)] = describePayloadShape(
        (value as Record<string, unknown>)[key],
        depth + 1,
      )
    }
    return shape
  }
  return typeof value
}
