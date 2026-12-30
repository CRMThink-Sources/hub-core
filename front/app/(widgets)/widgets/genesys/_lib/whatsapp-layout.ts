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

/**
 * Só telefone e template: as variáveis vêm do card. Template que pede dado que
 * o card não tem fica para a aba, onde dá para digitar.
 */
export type WhatsappFormState = {
  phones: CardPhone[]
  phone: string
  templates: WhatsappTemplate[]
  templateId: string
  /** Valores das variáveis tirados do card para o template escolhido. */
  values: Record<string, string>
  /** Liga os avisos só depois da primeira tentativa de enviar. */
  showErrors: boolean
  sending: boolean
  error: string | null
}

export const PHONE_BLOCK = 'phone'
export const TEMPLATE_BLOCK = 'template'

export function selectedTemplate(
  state: Pick<WhatsappFormState, 'templates' | 'templateId'>,
): WhatsappTemplate | null {
  return state.templates.find(t => t.id === state.templateId) ?? null
}

/** Variáveis que o card não preencheu. */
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

  const missing = missingVariables(state)
  if (missing.length === 0) return null

  const names = missing.map(v => v.description || `{{${v.id}}}`).join(', ')
  return `O card não tem o dado para: ${names}. Use a aba "Genesys - WhatsApp" para preencher à mão.`
}

function phoneLabel(phone: CardPhone): string {
  return [formatPhone(phone.value), phoneTypeLabel(phone.type), phone.owner]
    .filter(Boolean)
    .join(' · ')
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

  blocks.preview = {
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

  return {
    blocks,
    primaryButton: {
      title: 'Enviar WhatsApp',
      ...(state.sending && { state: 'loading' as const }),
    },
    secondaryButton: { title: 'Cancelar' },
  }
}
