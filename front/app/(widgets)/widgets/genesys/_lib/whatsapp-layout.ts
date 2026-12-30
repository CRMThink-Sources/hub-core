import { formatPhone, phoneTypeLabel, type CardPhone } from './card-phones'
import {
  isValidParameterValue,
  renderTemplateBody,
  type WhatsappTemplate,
} from './whatsapp-client'

/**
 * `LayoutDto` da interface nativa do `CRM_XXX_DETAIL_ACTIVITY`: o Bitrix desenha
 * o formulário na própria barra da timeline, e a página do app fica escondida.
 */
export type LayoutBlock = {
  type: string
  visible?: boolean
  properties: Record<string, unknown>
}

export type ActivityLayout = {
  blocks: Record<string, LayoutBlock>
  primaryButton: { title: string; state?: 'loading' | 'disabled' }
  secondaryButton: { title: string }
}

export type WhatsappFormState = {
  phones: CardPhone[]
  phone: string
  templates: WhatsappTemplate[]
  templateId: string
  /** Pré-preenchidos pelo card; o usuário pode editar. */
  values: Record<string, string>
  /** Liga os avisos só depois da primeira tentativa de enviar. */
  showErrors: boolean
  sending: boolean
  error: string | null
}

export const PHONE_BLOCK = 'phone'
export const TEMPLATE_BLOCK = 'template'
export const PREVIEW_BLOCK = 'preview'
const VARIABLE_PREFIX = 'var_'

export function variableBlockId(variableId: string): string {
  return `${VARIABLE_PREFIX}${variableId}`
}

/** Id da variável quando o bloco é um campo de variável; senão `null`. */
export function variableIdOf(blockId: string): string | null {
  return blockId.startsWith(VARIABLE_PREFIX)
    ? blockId.slice(VARIABLE_PREFIX.length)
    : null
}

export function selectedTemplate(
  state: Pick<WhatsappFormState, 'templates' | 'templateId'>,
): WhatsappTemplate | null {
  return state.templates.find(t => t.id === state.templateId) ?? null
}

/** Variáveis ainda sem valor válido. */
export function missingVariables(
  state: WhatsappFormState,
): WhatsappTemplate['variables'] {
  const template = selectedTemplate(state)
  if (!template) return []
  return template.variables.filter(
    v => !isValidParameterValue(state.values[v.id] ?? ''),
  )
}

/** O que impede o envio agora; `null` quando dá para enviar. */
export function blockingProblem(state: WhatsappFormState): string | null {
  if (state.phones.length === 0) return 'Nenhum telefone neste card.'
  if (!selectedTemplate(state)) return 'Escolha um template.'

  return missingVariables(state).length > 0
    ? 'Preencha as variáveis do template.'
    : null
}

function phoneLabel(phone: CardPhone): string {
  return [formatPhone(phone.value), phoneTypeLabel(phone.type), phone.owner]
    .filter(Boolean)
    .join(' · ')
}

/** Separado para atualizar só a prévia ao digitar, sem tirar o foco do campo. */
export function previewBlock(state: WhatsappFormState): LayoutBlock {
  const template = selectedTemplate(state)
  return {
    type: 'withTitle',
    visible: template !== null,
    properties: {
      title: 'Prévia',
      block: {
        type: 'text',
        properties: {
          value: template
            ? renderTemplateBody(template.body, state.values)
            : '',
          multiline: true,
          color: 'base_70',
        },
      },
    },
  }
}

export function buildWhatsappLayout(state: WhatsappFormState): ActivityLayout {
  const template = selectedTemplate(state)
  const problem =
    state.error ?? (state.showErrors ? blockingProblem(state) : null)

  const blocks: Record<string, LayoutBlock> = {}

  if (problem) {
    blocks.error = {
      type: 'section',
      properties: {
        type: 'danger',
        blocks: { text: { type: 'text', properties: { value: problem } } },
      },
    }
  }

  blocks[PHONE_BLOCK] = {
    type: 'select',
    properties: {
      title: 'Para quem',
      selectedValue: state.phone,
      values: state.phones.length
        ? Object.fromEntries(state.phones.map(p => [p.value, phoneLabel(p)]))
        : { '': 'Nenhum telefone neste card' },
      disabled: state.sending || state.phones.length === 0,
    },
  }

  blocks[TEMPLATE_BLOCK] = {
    type: 'select',
    properties: {
      title: 'Template',
      selectedValue: state.templateId,
      values: {
        '': 'Escolha um template',
        ...Object.fromEntries(state.templates.map(t => [t.id, t.name])),
      },
      disabled: state.sending,
    },
  }

  const missing = new Set(missingVariables(state).map(v => v.id))
  for (const variable of template?.variables ?? []) {
    blocks[variableBlockId(variable.id)] = {
      type: 'input',
      properties: {
        title: variable.description || `Variável {{${variable.id}}}`,
        value: state.values[variable.id] ?? '',
        placeholder: `Valor de {{${variable.id}}}`,
        disabled: state.sending,
        errorText:
          state.showErrors && missing.has(variable.id) ? 'Obrigatório' : '',
      },
    }
  }

  blocks[PREVIEW_BLOCK] = previewBlock(state)

  return {
    blocks,
    primaryButton: {
      title: 'Enviar WhatsApp',
      ...(state.sending && { state: 'loading' as const }),
    },
    secondaryButton: { title: 'Cancelar' },
  }
}
