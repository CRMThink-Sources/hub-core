import type {
  ConnectorTemplate,
  TemplateButton,
  TemplateCategory,
  TemplateComponent,
  TemplateParameterFormat,
  TemplateStatus,
} from '@/app/hooks/use-connector-templates'
import { templateHeaderOf } from './template-header'

/**
 * Regras puras da aba de templates: leitura dos componentes, busca e filtros,
 * quem pode ser editado e o estado inicial do formulário de edição.
 */

/** Texto de um componente (`BODY`, `FOOTER`), ou vazio. */
export function componentText(
  components: TemplateComponent[],
  type: 'BODY' | 'FOOTER',
): string {
  const text = components.find(c => c.type === type)?.text
  return typeof text === 'string' ? text : ''
}

export type TemplateFilters = {
  query: string
  status: TemplateStatus | 'ALL'
  category: TemplateCategory | 'ALL'
  onlyImage: boolean
}

export const EMPTY_FILTERS: TemplateFilters = {
  query: '',
  status: 'ALL',
  category: 'ALL',
  onlyImage: false,
}

export function hasActiveFilters(filters: TemplateFilters): boolean {
  return (
    filters.query.trim() !== '' ||
    filters.status !== 'ALL' ||
    filters.category !== 'ALL' ||
    filters.onlyImage
  )
}

/** Busca por nome e corpo, sem diferenciar maiúsculas nem acentos. */
export function filterTemplates(
  templates: ConnectorTemplate[],
  filters: TemplateFilters,
): ConnectorTemplate[] {
  const query = normalize(filters.query.trim())
  return templates.filter(template => {
    if (filters.status !== 'ALL' && template.status !== filters.status) {
      return false
    }
    if (filters.category !== 'ALL' && template.category !== filters.category) {
      return false
    }
    if (
      filters.onlyImage &&
      templateHeaderOf(template.components) !== 'IMAGE'
    ) {
      return false
    }
    if (!query) return true
    return (
      normalize(template.name).includes(query) ||
      normalize(componentText(template.components, 'BODY')).includes(query)
    )
  })
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/**
 * A Meta só deixa editar template aprovado ou rejeitado (pausado também, mas o
 * provedor não informa esse estado). Pendente está em análise.
 */
export function canEditTemplate(status: TemplateStatus): boolean {
  return status === 'APPROVED' || status === 'REJECTED'
}

/** Categoria de template aprovado não muda numa edição. */
export function categoryLocked(status: TemplateStatus): boolean {
  return status === 'APPROVED'
}

/** Trecho do texto de preview: texto puro ou uma variável (`{{1}}`, `{{nome}}`). */
export type PreviewSegment = { text: string; variable: boolean }

/** Separa as variáveis `{{n}}` para o preview destacá-las. */
export function previewSegments(text: string): PreviewSegment[] {
  const segments: PreviewSegment[] = []
  let last = 0
  for (const match of text.matchAll(/\{\{\s*[A-Za-z0-9_]+\s*\}\}/g)) {
    const start = match.index ?? 0
    if (start > last) {
      segments.push({ text: text.slice(last, start), variable: false })
    }
    segments.push({ text: match[0], variable: true })
    last = start + match[0].length
  }
  if (last < text.length) {
    segments.push({ text: text.slice(last), variable: false })
  }
  return segments
}

const BUTTON_TYPES = ['QUICK_REPLY', 'URL', 'PHONE_NUMBER', 'COPY_CODE']

/** Estado do formulário a partir de um template existente (modo edição). */
export type TemplateFormInitial = {
  name: string
  category: TemplateCategory
  language: string
  body: string
  footer: string
  header: 'NONE' | 'IMAGE'
  /** Formato das variáveis; fixo depois da criação. */
  parameterFormat: TemplateParameterFormat
  /** Exemplo de cada variável, por número (`'1'`) ou por nome. */
  examples: Record<string, string>
  buttons: TemplateButton[]
}

export function formInitialOf(
  template: ConnectorTemplate,
): TemplateFormInitial {
  const body = template.components.find(c => c.type === 'BODY')
  const bodyText = typeof body?.text === 'string' ? body.text : ''
  const parameterFormat = template.parameterFormat ?? 'POSITIONAL'
  const variables = extractBodyVariables(bodyText, parameterFormat)
  const rawExample = body?.example as
    | {
        body_text?: unknown[][]
        body_text_named_params?: { param_name?: unknown; example?: unknown }[]
      }
    | undefined
  const examples: Record<string, string> = {}
  if (parameterFormat === 'NAMED') {
    for (const item of rawExample?.body_text_named_params ?? []) {
      if (
        typeof item.param_name === 'string' &&
        typeof item.example === 'string'
      ) {
        examples[item.param_name] = item.example
      }
    }
  } else {
    const sample = rawExample?.body_text?.[0]
    variables.forEach((variable, i) => {
      const value = Array.isArray(sample) ? sample[i] : undefined
      if (typeof value === 'string') examples[variable] = value
    })
  }

  const rawButtons = template.components.find(
    c => c.type === 'BUTTONS',
  )?.buttons
  const buttons = (Array.isArray(rawButtons) ? rawButtons : [])
    .filter(button => BUTTON_TYPES.includes(button.type))
    .map(toEditableButton)

  return {
    name: template.name,
    category: template.category,
    language: template.language,
    body: bodyText,
    footer: componentText(template.components, 'FOOTER'),
    header:
      templateHeaderOf(template.components) === 'IMAGE' ? 'IMAGE' : 'NONE',
    parameterFormat,
    examples,
    buttons,
  }
}

/** O botão lido da Meta no formato de cadastro (exemplo de URL vem em lista). */
function toEditableButton(button: TemplateButton): TemplateButton {
  switch (button.type) {
    case 'QUICK_REPLY':
      return { type: 'QUICK_REPLY', text: button.text ?? '' }
    case 'URL':
      return {
        type: 'URL',
        text: button.text ?? '',
        url: button.url ?? '',
        ...(Array.isArray(button.example) && button.example.length
          ? { example: button.example.map(String) }
          : {}),
      }
    case 'PHONE_NUMBER':
      return {
        type: 'PHONE_NUMBER',
        text: button.text ?? '',
        phone_number: button.phone_number ?? '',
      }
    case 'COPY_CODE': {
      // A Meta devolve o exemplo como lista; o cadastro manda texto.
      const example: unknown = (button as { example?: unknown }).example
      const first: unknown = Array.isArray(example) ? example[0] : example
      return {
        type: 'COPY_CODE',
        example: typeof first === 'string' ? first : '',
      }
    }
  }
}

/** Limites da Meta para o texto do template. */
export const TEMPLATE_TEXT_LIMITS = { body: 1024, footer: 60 } as const

/**
 * Insere a próxima variável (`{{n+1}}`) na posição do cursor e devolve o texto
 * novo e onde o cursor fica, logo depois dela.
 */
export function insertNextVariable(
  text: string,
  cursor: number,
): { text: string; cursor: number } {
  const used = [...text.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map(m => Number(m[1]))
  const token = `{{${(used.length ? Math.max(...used) : 0) + 1}}}`
  const at = Math.min(Math.max(cursor, 0), text.length)
  return {
    text: text.slice(0, at) + token + text.slice(at),
    cursor: at + token.length,
  }
}

/**
 * Nome de variável nomeada aceito pela Meta: minúsculas, dígitos e `_`. **A mesma
 * regra vive em `api/.../domain/template-variables.ts`**; se divergirem, o formulário
 * aceita um nome que a API recusa.
 */
export const NAMED_VARIABLE_REGEX = /^[a-z0-9_]+$/

const BODY_PLACEHOLDER = /\{\{([^{}]*)\}\}/g

/** Variável numerada (`{{1}}`) ou nomeada (`{{nome}}`), as que o formulário gera. */
function isPositionalKey(key: string): boolean {
  return /^\d+$/.test(key)
}

/**
 * Variáveis do corpo, sem repetição. Posicional: ordem numérica (a Meta lê o
 * exemplo nessa ordem). Nomeado: ordem de aparição. Variável do outro formato não
 * entra: ela é reportada por `mixedVariableOf`.
 */
export function extractBodyVariables(
  text: string,
  format: TemplateParameterFormat,
): string[] {
  const found: string[] = []
  for (const match of text.matchAll(BODY_PLACEHOLDER)) {
    const key = (match[1] ?? '').trim()
    if (!key || found.includes(key)) continue
    if (
      format === 'POSITIONAL' ? isPositionalKey(key) : !isPositionalKey(key)
    ) {
      found.push(key)
    }
  }
  return format === 'POSITIONAL'
    ? found.sort((a, b) => Number(a) - Number(b))
    : found
}

/**
 * Primeira variável que não é do formato do template (nome em template numerado ou
 * número em template nomeado), ou `null`. Mistura é reprovada na revisão da Meta.
 */
export function mixedVariableOf(
  text: string,
  format: TemplateParameterFormat,
): string | null {
  for (const match of text.matchAll(BODY_PLACEHOLDER)) {
    const key = (match[1] ?? '').trim()
    if (!key) continue
    if (
      format === 'POSITIONAL' ? !isPositionalKey(key) : isPositionalKey(key)
    ) {
      return key
    }
  }
  return null
}

/** Por que o nome digitado para a variável não serve, ou `null` se serve. */
export type VariableNameProblem = 'empty' | 'invalid' | 'duplicate'

export function variableNameProblem(
  name: string,
  body: string,
): VariableNameProblem | null {
  const trimmed = name.trim()
  if (!trimmed) return 'empty'
  if (!NAMED_VARIABLE_REGEX.test(trimmed) || isPositionalKey(trimmed)) {
    return 'invalid'
  }
  if (extractBodyVariables(body, 'NAMED').includes(trimmed)) return 'duplicate'
  return null
}

/**
 * Insere `{{nome}}` na posição do cursor. Nome já usado não duplica: devolve o
 * texto como está e leva o cursor para depois da variável que já existe.
 */
export function insertNamedVariable(
  text: string,
  cursor: number,
  name: string,
): { text: string; cursor: number; duplicate: boolean } {
  const existing = new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`).exec(text)
  if (existing) {
    return {
      text,
      cursor: existing.index + existing[0].length,
      duplicate: true,
    }
  }
  const token = `{{${name}}}`
  const at = Math.min(Math.max(cursor, 0), text.length)
  return {
    text: text.slice(0, at) + token + text.slice(at),
    cursor: at + token.length,
    duplicate: false,
  }
}

/**
 * `example` do componente BODY como a Meta lê: lista de valores em ordem
 * (`body_text`) no posicional, e pares nome/valor (`body_text_named_params`) no
 * nomeado. Sem variável, sem exemplo.
 */
export function buildBodyExample(
  variables: string[],
  examples: Record<string, string>,
  format: TemplateParameterFormat,
): Record<string, unknown> | undefined {
  if (variables.length === 0) return undefined
  const valueOf = (v: string) => (examples[v] ?? '').trim()
  return format === 'NAMED'
    ? {
        body_text_named_params: variables.map(v => ({
          param_name: v,
          example: valueOf(v),
        })),
      }
    : { body_text: [variables.map(valueOf)] }
}

/** O primeiro motivo que ainda impede salvar, como chave de tradução. */
export function firstMissingKey(input: {
  nameValid: boolean
  body: string
  examplesFilled: boolean
  headerViolation: string | null
  /** Variável de outro formato no corpo; ausente = sem mistura. */
  mixedVariable?: string | null
}): string | null {
  if (!input.nameValid) return 'form.pendente.nome'
  if (!input.body.trim()) return 'form.pendente.corpo'
  if (input.mixedVariable) return 'form.pendente.mistura'
  if (!input.examplesFilled) return 'form.pendente.exemplos'
  if (input.headerViolation)
    return `form.cabecalho.erros.${input.headerViolation}`
  return null
}
