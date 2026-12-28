import { ZApiEventHandler } from '../z-api-event-handler'
import { ReceivedMessageEvent } from './z-api'
import { enqueueThinkzapInboundJob } from '@/queue/thinkzap-inbound.queue'
import { apiLogger } from '@/shared/infra/logger'
import { randomUUID } from 'crypto'

/**
 * `jobId` determinístico pra colapsar reentrega do mesmo evento no BullMQ.
 *
 * A Z-API reusa `messageId` entre envio, edição e remoção da mesma mensagem —
 * `event.messageId` sozinho colidiria o job de edição com o do envio original.
 * A operação entra na chave por isso: são eventos distintos sobre o mesmo
 * `messageId`, não a mesma entrega reenviada.
 *
 * `:` fica de fora de propósito — BullMQ rejeita ("Custom Id cannot contain :").
 */
export function resolveZApiInboundJobId(event: ReceivedMessageEvent): string {
  // Namespace próprio para o enviado pelo aparelho: o `messageId` é do mesmo espaço
  // do inbound, e colidir colapsaria eventos de significados diferentes.
  const prefix = event.fromMe ? 'zapi-me' : 'zapi'
  if (event.isEdit) return `${prefix}-edit-${event.editMessageId}`
  if (event.notification === 'REVOKE') {
    return `${prefix}-revoke-${event.messageId}`
  }
  return `${prefix}-${event.messageId}`
}

/** `type` do job de mensagem enviada pelo próprio aparelho (celular/WhatsApp Web). */
export const ZAPI_SENT_BY_ME_JOB_TYPE = 'sent-by-me'

/** `type` do job de reação do contato a uma mensagem. */
export const ZAPI_REACTION_JOB_TYPE = 'reaction'

/**
 * `jobId` de uma reação. Leva o horário e o valor da reação, e não só o `messageId`:
 * a Z-API pode reusar o `messageId` quando o mesmo contato troca a reação na mesma
 * mensagem, e o BullMQ guarda o `jobId` por 24h — com a chave curta, "👍 → ❤️ → 👍"
 * perderia o terceiro evento como se fosse reentrega. Só a reentrega **idêntica**
 * (mesmo id, horário e valor) colapsa. Reação removida chega com `value` vazio.
 *
 * `:` fica de fora — BullMQ rejeita ("Custom Id cannot contain :").
 */
export function resolveZApiReactionJobId(event: ReceivedMessageEvent): string {
  const value = event.reaction?.value || 'removed'
  return `zapi-reaction-${event.messageId}-${event.reaction?.time ?? 0}-${value}`
}

/** `type` do job de aviso de ligação. */
export const ZAPI_CALL_EVENT_JOB_TYPE = 'call-event'

/**
 * Avisos de uma ligação feita pelo SDK. `CALL_RECEIVED` fica de fora e segue como
 * mensagem; `CALL_MISSED_VOICE`/`VIDEO` (linha sem ligações) também.
 */
const CALL_NOTIFICATIONS = new Set([
  'CALL_ACCEPTED',
  'CALL_STARTED',
  'CALL_ENDED',
  'CALL_MISSED',
])

/**
 * Espera o navegador encerrar o registro primeiro (ele sabe se foi recusada) e,
 * se o Bitrix falhar, insiste por cerca de 1 h: o link pode vencer.
 */
const CALL_EVENT_JOB_OPTIONS = {
  delay: 30_000,
  attempts: 7,
  backoff: { type: 'exponential', delay: 60_000 },
} as const

export class ReceivedMessageHandler implements ZApiEventHandler {
  eventType = 'ReceivedCallback'

  async handle(event: ReceivedMessageEvent): Promise<void> {
    // Antes de tudo: não é mensagem, e os avisos de uma ligação repetem o
    // `messageId`, então o `jobId` de mensagem descartaria o de encerramento.
    if (CALL_NOTIFICATIONS.has(event.notification) && event.callId) {
      await this.handleCallEvent(event)
      return
    }

    // Antes do `fromMe`: reação não é mensagem, venha do contato ou do aparelho. Sem este
    // desvio ela entrava no fluxo de mensagem como `TEXT` vazio.
    if (event.reaction) {
      await this.handleReaction(event)
      return
    }

    if (event.fromMe) {
      await this.handleSentByMe(event)
      return
    }

    const traceKey = randomUUID()
    apiLogger.info(
      {
        event: 'webhook.received',
        app: 'thinkzap',
        source: 'z-api',
        eventType: this.eventType,
        instanceId: event.instanceId,
        messageId: event.messageId,
        phone: event.phone,
        isGroup: event.isGroup,
        hasImage: Boolean(event.image),
        hasAudio: Boolean(event.audio),
        hasVideo: Boolean(event.video),
        traceKey,
      },
      'Received Z-API message event',
    )

    // if (this.checkIfMessageIsFromGroupOrNewsletter(event)) return
    await enqueueThinkzapInboundJob(
      {
        source: 'z-api',
        type: 'received-message',
        body: event,
        traceKey,
      },
      { jobId: resolveZApiInboundJobId(event) },
    )
  }

  private async handleCallEvent(event: ReceivedMessageEvent): Promise<void> {
    const traceKey = randomUUID()
    apiLogger.info(
      {
        event: 'webhook.received',
        app: 'thinkzap',
        source: 'z-api',
        eventType: this.eventType,
        instanceId: event.instanceId,
        notification: event.notification,
        callId: event.callId,
        hasRecording: Boolean(event.callRecordingUrl),
        traceKey,
      },
      'Received Z-API call event',
    )

    await enqueueThinkzapInboundJob(
      {
        source: 'z-api',
        type: ZAPI_CALL_EVENT_JOB_TYPE,
        body: event,
        traceKey,
      },
      {
        jobId: `zapi-call-${event.callId}-${event.notification}`,
        ...CALL_EVENT_JOB_OPTIONS,
      },
    )
  }

  /**
   * Reação a uma mensagem. A do **próprio aparelho** (`fromMe`) é descartada aqui, sem
   * I/O: o operador reagiu pelo celular, e a linha não espelha reação para o Bitrix. A do
   * contato vai para a fila, com tipo próprio, para o worker replicar no chat.
   */
  private async handleReaction(event: ReceivedMessageEvent): Promise<void> {
    if (event.fromMe) {
      apiLogger.debug(
        {
          app: 'thinkzap',
          source: 'z-api',
          instanceId: event.instanceId,
          messageId: event.messageId,
          fromMe: true,
        },
        'Z-API reaction sent from the device — discarding',
      )
      return
    }

    const traceKey = randomUUID()
    apiLogger.info(
      {
        event: 'webhook.received',
        app: 'thinkzap',
        source: 'z-api',
        eventType: this.eventType,
        instanceId: event.instanceId,
        messageId: event.messageId,
        phone: event.phone,
        isGroup: event.isGroup,
        reaction: true,
        traceKey,
      },
      'Received Z-API reaction event',
    )

    await enqueueThinkzapInboundJob(
      {
        source: 'z-api',
        type: ZAPI_REACTION_JOB_TYPE,
        body: event,
        traceKey,
      },
      { jobId: resolveZApiReactionJobId(event) },
    )
  }

  /**
   * Enviada pelo próprio número. Só chega com `notifySentByMe` ligado na instância,
   * que é o toggle de espelhamento da linha.
   *
   * `fromApi` descarta aqui, sem I/O: é a mensagem que **nós** mandamos (canal aberto,
   * widget, robôs) voltando — ela já está no Bitrix. O toggle não é checado aqui: exige
   * resolver o item da SPA, e o webhook tem de responder rápido; o worker checa.
   */
  private async handleSentByMe(event: ReceivedMessageEvent): Promise<void> {
    if (event.fromApi) {
      apiLogger.debug(
        {
          app: 'thinkzap',
          source: 'z-api',
          instanceId: event.instanceId,
          messageId: event.messageId,
          fromMe: true,
          fromApi: true,
        },
        'Z-API message sent through the API — discarding',
      )
      return
    }

    const traceKey = randomUUID()
    apiLogger.info(
      {
        event: 'webhook.received',
        app: 'thinkzap',
        source: 'z-api',
        eventType: this.eventType,
        instanceId: event.instanceId,
        messageId: event.messageId,
        phone: event.phone,
        isGroup: event.isGroup,
        fromMe: true,
        traceKey,
      },
      'Received Z-API message sent from the device',
    )

    await enqueueThinkzapInboundJob(
      {
        source: 'z-api',
        type: ZAPI_SENT_BY_ME_JOB_TYPE,
        body: event,
        traceKey,
      },
      { jobId: resolveZApiInboundJobId(event) },
    )
  }
}
