import { GENESYS_ACTIVITY_TYPE_ID } from './ensure-genesys-activity-type'
import type {
  WhatsappDispatch,
  WhatsappReply,
} from '../domain/repositories/whatsapp-dispatch.repository'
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
> &
  Partial<Pick<WhatsappDispatch, 'replies'>>

// O card mostra as últimas; o histórico completo fica no Genesys.
const REPLIES_SHOWN = 10
const REPLY_PREVIEW = 300

const replyTime = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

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

  const replies = dispatch.replies ?? []
  if (replies.length > 0) {
    blocks.replies = withTitle(
      'Respostas do cliente',
      replies.slice(-REPLIES_SHOWN).map(formatReply).join('\n'),
      true,
    )
  }

  const tags: Record<string, Tag> = { status: statusTag(dispatch.status) }
  if (replies.length > 0) tags.reply = { type: 'success', title: 'Respondido' }

  return {
    icon: { code: ICON_CODE },
    header: { title: 'WhatsApp enviado', tags },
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

function formatReply(reply: WhatsappReply): string {
  const at = new Date(reply.at)
  const when = Number.isNaN(at.getTime()) ? '' : replyTime.format(at)
  const text =
    reply.text.length > REPLY_PREVIEW
      ? `${reply.text.slice(0, REPLY_PREVIEW)}…`
      : reply.text
  return when ? `${when}  ${text}` : text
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
