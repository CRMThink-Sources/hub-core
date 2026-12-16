import type { GenesysMessagingTemplate } from '../infra/clients/genesys.client'

export type WhatsappTemplateView = {
  id: string
  name: string
  /** Nome e idioma do template na Meta: é por eles que a Meta aprova. */
  metaName: string
  language: string
  body: string
  variables: { id: string; description: string | null }[]
  buttons: string[]
}

/** Sem nome/idioma da Meta o Genesys não tem o que mandar: fica fora da lista. */
export function toTemplateView(
  template: GenesysMessagingTemplate,
): WhatsappTemplateView | null {
  const whatsApp = template.messagingTemplate?.whatsApp
  if (!whatsApp?.name || !whatsApp.language) return null

  return {
    id: template.id,
    name: template.name,
    metaName: whatsApp.name,
    language: whatsApp.language,
    body: template.texts?.[0]?.content ?? '',
    variables: (template.substitutions ?? []).map(s => ({
      id: s.id,
      description: s.description ?? null,
    })),
    buttons: (whatsApp.buttons ?? [])
      .map(b => b.contentText ?? '')
      .filter(Boolean),
  }
}

export function renderTemplateBody(
  body: string,
  values: Record<string, string>,
): string {
  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, id: string) =>
    values[id] !== undefined ? values[id] : match,
  )
}

/** Regra da Meta: valor sem quebra de linha, tabulação ou mais de 4 espaços seguidos. */
export function isValidParameterValue(value: string): boolean {
  return value.trim() !== '' && !/[\n\r\t]/.test(value) && !/ {5,}/.test(value)
}

/**
 * Só dígitos, com o DDI na frente. O Genesys recusa `+`, espaço e máscara; o
 * Bitrix grava do jeito que o usuário digitou, às vezes com o zero de longa
 * distância. Com `+` ou `00` o DDI já veio: completar com 55 mandaria a
 * mensagem para outro número.
 */
export function toWhatsappAddress(raw: string): string | null {
  const value = raw.trim().replace(/^(tel|sip):/i, '')
  const international = value.startsWith('+') || /^\D*00/.test(value)

  if (international) {
    const withCountry = value.replace(/\D/g, '').replace(/^00/, '')
    return withCountry.length >= 8 && withCountry.length <= 15
      ? withCountry
      : null
  }

  const digits = value.replace(/\D/g, '').replace(/^0+/, '')

  if (digits.length === 10 || digits.length === 11) return `55${digits}`
  if (
    digits.startsWith('55') &&
    (digits.length === 12 || digits.length === 13)
  ) {
    return digits
  }
  return null
}

/** Mesmo número em formatos diferentes (máscara, `tel:`, zero, DDI). */
export function isSamePhone(a: string, b: string): boolean {
  const left = toWhatsappAddress(a)
  return left !== null && left === toWhatsappAddress(b)
}

/**
 * Status final: depois dele o Genesys não muda mais a mensagem. `read` entra
 * porque é o último passo de uma entrega bem-sucedida.
 */
export const FINAL_MESSAGE_STATUSES = new Set([
  'read',
  'delivery-failed',
  'failed',
  'send_failed',
])

export function isFailedStatus(status: string): boolean {
  return (
    status === 'delivery-failed' ||
    status === 'failed' ||
    status === 'send_failed'
  )
}

/** A Meta devolve isso quando o template não existe aprovado naquele idioma. */
export function isTemplateNotApprovedError(message: string | null): boolean {
  return Boolean(message && /template name .* does not exist/i.test(message))
}

/**
 * Limite da Meta para templates de marketing (erro 131049): o número recebeu
 * marketing demais ou interagiu pouco, e a Meta segura a entrega.
 */
export function isMarketingLimitedError(message: string | null): boolean {
  return Boolean(message && /healthy ecosystem engagement/i.test(message))
}

export type DeliveryFailureCode =
  | 'genesys.whatsapp.template_not_approved'
  | 'genesys.whatsapp.marketing_limited'
  | 'genesys.whatsapp.delivery_failed'

export function classifyDeliveryFailure(
  message: string | null,
): DeliveryFailureCode {
  if (isTemplateNotApprovedError(message)) {
    return 'genesys.whatsapp.template_not_approved'
  }
  if (isMarketingLimitedError(message)) {
    return 'genesys.whatsapp.marketing_limited'
  }
  return 'genesys.whatsapp.delivery_failed'
}

/** O motivo da Meta vem em inglês; o card mostra o que fazer, em português. */
export function deliveryFailureText(message: string | null): string | null {
  if (!message) return null

  switch (classifyDeliveryFailure(message)) {
    case 'genesys.whatsapp.marketing_limited':
      return 'A Meta limitou mensagens de marketing para este número. Peça para o cliente mandar uma mensagem antes, use um template de utilidade ou tente outro número.'
    case 'genesys.whatsapp.template_not_approved':
      return 'O template não está aprovado na Meta com esse nome e idioma. Confira no WhatsApp Manager.'
    default:
      return message
  }
}
