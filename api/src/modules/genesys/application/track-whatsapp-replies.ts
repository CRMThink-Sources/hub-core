import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import type {
  WhatsappDispatch,
  WhatsappDispatchRepository,
  WhatsappReply,
} from '../domain/repositories/whatsapp-dispatch.repository'
import { isFailedStatus } from '../domain/whatsapp-template'
import type {
  GenesysClient,
  GenesysMessage,
} from '../infra/clients/genesys.client'
import { buildWhatsappActivityLayout } from './build-whatsapp-activity'
import { isBitrixDenial } from './bitrix-denial'

export type TrackRepliesDeps = {
  genesys: Pick<GenesysClient, 'getMessagingConversation' | 'getMessage'>
  bitrix: BitrixMethodCaller
  dispatches: Pick<
    WhatsappDispatchRepository,
    'findById' | 'update' | 'findNextInConversation'
  >
}

export type RepliesOutcome = { dispatch: WhatsappDispatch; done: boolean }

export const REPLIES_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

const CUSTOMER_PURPOSES = new Set(['customer', 'external'])
const ENDED_STATES = new Set(['disconnected', 'terminated'])
const MAX_STORED = 50
const MAX_TEXT = 1000
// Conversa com rajada de mensagens não segura o job; o resto vem na próxima rodada.
const MAX_FETCH_PER_RUN = 20

/**
 * Traz para o disparo as mensagens que o cliente mandou na mesma conversa do
 * Genesys. A conversa do envio continua aberta e recebe a resposta; quando outro
 * disparo entra nela, o que vier depois é dele.
 */
export async function trackWhatsappReplies(
  deps: TrackRepliesDeps,
  dispatch: WhatsappDispatch,
  now = new Date(),
): Promise<RepliesOutcome> {
  const { conversationId } = dispatch
  if (
    !conversationId ||
    isFailedStatus(dispatch.status) ||
    now.getTime() - dispatch.createdAt.getTime() >= REPLIES_MAX_AGE_MS
  ) {
    return { dispatch, done: true }
  }

  const conversation =
    await deps.genesys.getMessagingConversation(conversationId)
  if (!conversation) return { dispatch, done: true }

  const next = await deps.dispatches.findNextInConversation(dispatch)
  const customers = conversation.participants.filter(p =>
    CUSTOMER_PURPOSES.has(p.purpose),
  )

  const known = new Set(dispatch.replies.map(r => r.id))
  // Lista cheia já descartou as mais antigas: sem este piso elas voltariam como novas.
  const oldest = dispatch.replies[0]
  const from =
    dispatch.replies.length >= MAX_STORED && oldest
      ? new Date(Date.parse(oldest.at) + 1)
      : dispatch.createdAt
  const candidates = customers
    .flatMap(p => p.messages ?? [])
    .filter(
      m =>
        m.messageId &&
        m.messageStatus === 'received' &&
        !known.has(m.messageId) &&
        isWithin(m.messageTime, from, next?.createdAt),
    )
  const pending = candidates.slice(0, MAX_FETCH_PER_RUN)

  const fresh: WhatsappReply[] = []
  for (const item of pending) {
    const message = await deps.genesys.getMessage(
      conversationId,
      item.messageId as string,
    )
    if (!message || message.direction !== 'inbound') continue

    fresh.push({
      id: message.id || (item.messageId as string),
      text: replyText(message).slice(0, MAX_TEXT),
      at: message.timestamp ?? item.messageTime ?? now.toISOString(),
    })
  }

  let current = dispatch
  if (fresh.length > 0) {
    const replies = [...dispatch.replies, ...fresh]
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
      .slice(-MAX_STORED)

    // O job de status grava em paralelo: status e atividade vêm do banco agora,
    // não da cópia lida no começo, senão o card voltaria ao status velho.
    const latest = (await deps.dispatches.findById(dispatch.id)) ?? dispatch

    // Card antes do banco: falhando o Bitrix, a próxima rodada acha as mesmas
    // mensagens como novas e tenta de novo.
    // Atividade apagada ou sem acesso não volta: não pode segurar as respostas.
    if (latest.activityId) {
      await deps.bitrix
        .callMethod('crm.activity.configurable.update', {
          id: latest.activityId,
          fields: { completed: true },
          layout: buildWhatsappActivityLayout({ ...latest, replies }),
        })
        .catch((err: unknown) => {
          if (!isBitrixDenial(err)) throw err
        })
    }
    current = await deps.dispatches.update(dispatch.id, { replies })
  }

  const ended =
    customers.length > 0 &&
    customers.every(p => (p.state && ENDED_STATES.has(p.state)) || p.endTime)

  const leftover = candidates.length > pending.length
  return { dispatch: current, done: (ended || next !== null) && !leftover }
}

function isWithin(
  time: string | undefined,
  from: Date,
  until: Date | undefined,
): boolean {
  const at = time ? Date.parse(time) : NaN
  if (Number.isNaN(at)) return false
  return at >= from.getTime() && (!until || at < until.getTime())
}

const MEDIA_LABEL: Record<string, string> = {
  Image: '[imagem]',
  Video: '[vídeo]',
  Audio: '[áudio]',
  File: '[arquivo]',
  Link: '[link]',
}

export function replyText(message: GenesysMessage): string {
  const normalized = message.normalizedMessage
  const text = normalized?.text?.trim()
  if (text) return text

  for (const content of normalized?.content ?? []) {
    const button = content.buttonResponse?.text?.trim()
    if (button) return button

    const body = content.text?.body?.trim()
    if (body) return body

    if (content.attachment) {
      const label = MEDIA_LABEL[content.attachment.mediaType ?? ''] ?? '[anexo]'
      const caption = content.attachment.text?.trim()
      return caption ? `${label} ${caption}` : label
    }

    if (content.contentType === 'Location') return '[localização]'
  }

  return '[mensagem sem texto]'
}
