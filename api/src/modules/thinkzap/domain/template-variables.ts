/**
 * Variáveis do corpo de um template do WhatsApp Oficial.
 *
 * A Meta tem dois formatos de parâmetro, e um template usa **um só**: posicional
 * (`{{1}}`, `{{2}}`) ou nomeado (`{{nome_cliente}}`). Misturar os dois é reprovado na
 * revisão, então a recusa vem daqui, antes de submeter.
 */

export type TemplateParameterFormat = 'POSITIONAL' | 'NAMED'

/**
 * Nome de variável nomeada aceito pela Meta: minúsculas, dígitos e `_`. Mesma regra
 * do nome do template; o formulário espelha esta expressão.
 */
export const NAMED_VARIABLE_REGEX = /^[a-z0-9_]+$/

/** Placeholder estrito (duas chaves): o que o formulário gera e a Meta lê. */
const BODY_PLACEHOLDER = /\{\{([^{}]*)\}\}/g

/** Posicional: o `{{n}}` da Meta é um inteiro a partir de 1. */
const POSITIONAL_KEY = /^[1-9]\d*$/

/**
 * Formato declarado de um template lido do provider. A Meta omite o campo em template
 * antigo (e em criado fora do ThinkZap): sem formato, é posicional.
 */
export function parameterFormatOf(
  raw: string | undefined,
): TemplateParameterFormat {
  return raw?.toUpperCase() === 'NAMED' ? 'NAMED' : 'POSITIONAL'
}

/** Chaves das variáveis do corpo, sem repetição, na ordem de aparição. */
export function bodyVariableKeys(body: string): string[] {
  const keys: string[] = []
  for (const match of body.matchAll(BODY_PLACEHOLDER)) {
    const key = (match[1] ?? '').trim()
    if (!keys.includes(key)) keys.push(key)
  }
  return keys
}

export type TemplateVariableViolation =
  /** Variável nomeada em template posicional (ou o contrário). */
  | { code: 'mixed_formats'; key: string }
  /** Nome fora de `[a-z0-9_]+`. */
  | { code: 'invalid_name'; key: string }

/** Confere o corpo contra o formato declarado; devolve a primeira violação, se houver. */
export function validateBodyVariables(
  body: string,
  format: TemplateParameterFormat,
): TemplateVariableViolation | null {
  for (const key of bodyVariableKeys(body)) {
    if (format === 'POSITIONAL') {
      if (!POSITIONAL_KEY.test(key)) {
        return {
          code: NAMED_VARIABLE_REGEX.test(key)
            ? 'mixed_formats'
            : 'invalid_name',
          key,
        }
      }
    } else if (POSITIONAL_KEY.test(key) || /^\d+$/.test(key)) {
      return { code: 'mixed_formats', key }
    } else if (!NAMED_VARIABLE_REGEX.test(key)) {
      return { code: 'invalid_name', key }
    }
  }
  return null
}

/** Exemplo de uma variável nomeada, no formato `body_text_named_params` da Meta. */
export type NamedBodyExample = { param_name: string; example: string }

/** Chaves do corpo sem exemplo preenchido, em template nomeado. */
export function namedVariablesWithoutExample(
  body: string,
  examples: readonly NamedBodyExample[],
): string[] {
  const filled = new Set(
    examples.filter(e => e.example.trim() !== '').map(e => e.param_name),
  )
  return bodyVariableKeys(body).filter(key => !filled.has(key))
}
