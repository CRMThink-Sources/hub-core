import { GENESYS_ACTIVITY_TYPE_ID } from './ensure-genesys-activity-type'
import type { WhatsappDispatch } from '../domain/repositories/whatsapp-dispatch.repository'
import { deliveryFailureText } from '../domain/whatsapp-template'

/** Com o `messageId` vira a chave de idempotência da atividade. Contrato. */
export const GENESYS_WHATSAPP_ORIGINATOR = 'GENESYS_WA'

// `document` é código do sistema e já roda no Clicksign; ícone próprio fica para depois.
const ICON_CODE = 'document'

type Tag = {
  type: 'primary' | 'secondary' | 'success' | 'failure' | 'warning'
  title: string
}

const STATUS_TAG: Record<string, Tag> = {
  pending: { type: 'secondary', title: 'Enviando' },
  queued: { type: 'secondary', title: 'Na fila' },
  sent: { type: 'primary', title: 'Enviado' },
  'delivery-success': { type: 'success', title: 'Entregue' },
  read: { type: 'success', title: 'Lido' },
  'delivery-failed': { type: 'failure', title: 'Não entregue' },
  failed: { type: 'failure', title: 'Falhou' },
  send_failed: { type: 'failure', title: 'Falhou' },
}

export function statusTag(status: string): Tag {
  return STATUS_TAG[status] ?? { type: 'secondary', title: status }
}

type ActivityDispatch = Pick<
  WhatsappDispatch,
  | 'ownerTypeId'
  | 'ownerId'
  | 'messageId'
  | 'templateName'
  | 'toAddress'
  | 'body'
  | 'status'
  | 'errorMessage'
  | 'attributes'
>

export function buildWhatsappActivityLayout(
  dispatch: ActivityDispatch,
): Record<string, unknown> {
  const blocks: Record<string, unknown> = {
    phone: withTitle('Para', `+${dispatch.toAddress}`),
    template: withTitle('Template', dispatch.templateName),
    message: withTitle('Mensagem', dispatch.body, true),
  }

  const campaign = dispatch.attributes.hsm_campanha
  if (campaign) blocks.campaign = withTitle('Campanha', campaign)

  const responsible = dispatch.attributes.hsm_responsavel
  if (responsible) blocks.responsible = withTitle('Enviado por', responsible)

  const failure = deliveryFailureText(dispatch.errorMessage)
  if (failure) blocks.error = withTitle('Motivo da falha', failure, true)

  return {
    icon: { code: ICON_CODE },
    header: {
      title: 'WhatsApp enviado',
      tags: { status: statusTag(dispatch.status) },
    },
    // `logo` é obrigatório no BodyDto e aceita só códigos do enum do Bitrix.
    body: { logo: { code: ICON_CODE }, blocks },
  }
}

export function buildWhatsappActivity(
  dispatch: ActivityDispatch & { messageId: string },
): Record<string, unknown> {
  return {
    ownerTypeId: dispatch.ownerTypeId,
    ownerId: Number(dispatch.ownerId),
    fields: {
      typeId: GENESYS_ACTIVITY_TYPE_ID,
      completed: true,
      originatorId: GENESYS_WHATSAPP_ORIGINATOR,
      originId: dispatch.messageId,
    },
    layout: buildWhatsappActivityLayout(dispatch),
  }
}

function withTitle(
  title: string,
  value: string,
  multiline = false,
): Record<string, unknown> {
  return {
    type: 'withTitle',
    properties: {
      title,
      inline: true,
      block: {
        type: 'text',
        properties: multiline ? { value, multiline: true } : { value },
      },
    },
  }
}
