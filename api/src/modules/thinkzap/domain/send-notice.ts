/**
 * Regras puras do aviso de envio: quais disparos são acompanhados e que status
 * cada destinatário mostra.
 *
 * Nada aqui lê banco ou Bitrix, para que o comentário do CRM e a notificação
 * cheguem à mesma conclusão a partir das mesmas rows.
 */

/** Widget e robôs Bizproc. Canal aberto e bot não têm aviso de envio. */
export const TRACKED_SEND_ORIGINS = [
  'WIDGET',
  'WIDGET_ATTACHMENT',
  'ROBOT_MESSAGE',
  'ROBOT_BUTTONS',
  'ROBOT_TEMPLATE',
] as const

export function isTrackedSend(row: {
  origin: string
  smsMessageId: string | null
}): boolean {
  // O template de campanha de SMS usa a origem `WIDGET`: só o `smsMessageId` o
  // distingue, e a campanha já reporta status pelo provedor de SMS do Bitrix.
  if (row.smsMessageId !== null) return false
  return (TRACKED_SEND_ORIGINS as readonly string[]).includes(row.origin)
}

/**
 * Destinatário da campanha de marketing do Bitrix: a row que o provedor de SMS gravou
 * (`smsMessageId` preenchido; o template usa a origem `WIDGET`, então só ele distingue).
 *
 * Fica ao lado de `isTrackedSend`, e não dentro dele, de propósito: `isTrackedSend`
 * decide **o aviso** (comentário do CRM e sino), e a campanha não tem registro do CRM
 * nem operador. Entrega, leitura e recusa dela são gravadas, mas nunca viram aviso.
 */
export function isCampaignSend(row: { smsMessageId: string | null }): boolean {
  return row.smsMessageId !== null
}

export type RecipientState =
  | 'WAITING'
  | 'SENT'
  | 'DELIVERED'
  | 'READ'
  | 'FAILED'
  | 'PARTIAL'
  | 'UNKNOWN'

export type SendPart = {
  destination: string
  /** Estado da **fila**: recusa posterior ao aceite não tira a parte de `SENT`. */
  status: 'PENDING' | 'SENDING' | 'SENT' | 'FAILED' | 'UNKNOWN'
  rejectedAt: Date | null
  lastError: string | null
  failureCode: string | null
  failureReason: string | null
  /** Confirmação de entrega do provedor. Prevalece sobre uma recusa registrada. */
  deliveredAt: Date | null
  readAt: Date | null
}

export type RecipientSummary = {
  destination: string
  state: RecipientState
  /** A parte que explica o status, em `FAILED`, `PARTIAL` e `UNKNOWN`. */
  failedPart: SendPart | null
  /**
   * Alguma parte ficou sem confirmação, qualquer que seja o estado: uma falha ao
   * lado não pode esconder o "confira antes de reenviar".
   */
  hasUnconfirmed: boolean
}

// Entregue ou lido prova que a mensagem chegou: uma recusa registrada depois (ou
// fora de ordem) não a transforma em falha.
export const isDelivered = (part: SendPart) =>
  part.deliveredAt !== null || part.readAt !== null

const isFailed = (part: SendPart) =>
  part.status === 'FAILED' || (part.rejectedAt !== null && !isDelivered(part))

const isQueued = (part: SendPart) =>
  part.status === 'PENDING' || part.status === 'SENDING'

// ATENÇÃO: o filtro por status da aba Envios reproduz esta regra num `CASE` SQL
// (`recipientStateCase` em `prisma-send-list.repository.ts`). Mudou a precedência
// ou o que conta como falha, entregue ou na fila aqui? Mude lá junto, senão o
// filtro passa a incluir envio que a linha mostra com outro status.
function summarize(destination: string, parts: SendPart[]): RecipientSummary {
  const failed = parts.find(isFailed)
  const unknown = parts.find(part => part.status === 'UNKNOWN')
  const hasUnconfirmed = unknown !== undefined

  if (failed) {
    // Parte entregue/lida com recusa registrada deixa de ser falha (`isFailed`) e
    // volta a contar como enviada; a fila ainda precisa estar em SENT.
    const delivered = parts.some(
      part => part.status === 'SENT' && !isFailed(part),
    )
    return {
      destination,
      state: delivered ? 'PARTIAL' : 'FAILED',
      failedPart: failed,
      hasUnconfirmed,
    }
  }

  if (unknown) {
    return {
      destination,
      state: 'UNKNOWN',
      failedPart: unknown,
      hasUnconfirmed,
    }
  }

  let state: RecipientState = 'SENT'
  if (parts.some(isQueued)) state = 'WAITING'
  // O menor avanço entre as partes: basta uma ainda só enviada para não
  // anunciar Entregue ou Lido.
  else if (parts.every(part => part.readAt !== null)) state = 'READ'
  else if (parts.every(isDelivered)) state = 'DELIVERED'

  return { destination, state, failedPart: null, hasUnconfirmed }
}

/** Um item por destino, na ordem da primeira aparição. */
export function summarizeRecipients(parts: SendPart[]): RecipientSummary[] {
  const byDestination = new Map<string, SendPart[]>()

  for (const part of parts) {
    const group = byDestination.get(part.destination)
    if (group) group.push(part)
    else byDestination.set(part.destination, [part])
  }

  return Array.from(byDestination, ([destination, group]) =>
    summarize(destination, group),
  )
}

/**
 * A fila terminou todas as partes. Olha as partes, e não o resumo: um
 * destinatário já `FAILED` pode ainda ter parte por sair.
 */
export function isSettled(parts: SendPart[]): boolean {
  return !parts.some(isQueued)
}

/**
 * Destinatários que pedem atenção de quem enviou. `UNKNOWN` conta porque a
 * mensagem pode não ter saído e precisa de conferência antes de um reenvio.
 */
export function failureCount(recipients: RecipientSummary[]): number {
  return recipients.filter(
    ({ state }) =>
      state === 'FAILED' || state === 'PARTIAL' || state === 'UNKNOWN',
  ).length
}
