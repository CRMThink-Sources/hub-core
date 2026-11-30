import { zApiProgressKindOf } from '@/modules/thinkzap/application/record-zapi-delivery-progress'
import {
  enqueueThinkzapInboundJob,
  zApiStatusJobId,
} from '@/queue/thinkzap-inbound.queue'
import { randomUUID } from 'crypto'
import { ZApiEventHandler } from '../z-api-event-handler'
import { StatusCallbackEvent } from './z-api'

/**
 * Entrega e leitura da Z-API: enfileira o status para o worker gravar `delivered_at` e
 * `read_at` e atualizar o aviso do envio no CRM.
 *
 * Vai para a fila, e não direto ao banco, porque o `RECEIVED` chega ~1s depois do
 * `SENT` e pode vencer a gravação do id do provider pelo worker de envio: o job volta
 * com espera até a row existir (ver `processZApiDeliveryStatus`). Se o enfileiramento
 * falhar, o erro propaga e a Z-API reenvia o webhook.
 *
 * Só `RECEIVED`, `READ` e `PLAYED` entram na fila. O resto (`SENT`, `READ_BY_ME`...) é
 * reconhecido e descartado: sem handler o controller responde `404`, e o webhook passa
 * a parecer quebrado do lado do provider.
 *
 * Ele já foi o **reparo** da conversa do canal aberto: ao ver `SENT` numa mensagem do
 * widget ainda sem `chat_id`, chamava `EnsureWidgetOpenChannelConversation` na hora.
 * Isso abria **duas conversas** para um único envio. O `SENT` chega 1–3s depois do
 * aceite, e o job `open-channel` só grava o `chat_id` depois que o Bitrix responde —
 * a janela é de segundos, e nela o callback lia `NULL`, achava que a abertura tinha
 * falhado e postava de novo. O reparo saiu e **não deve voltar**: o job `open-channel`
 * é o único dono da abertura.
 */
export class StatusCallbackHandler implements ZApiEventHandler {
  eventType = 'MessageStatusCallback'

  constructor(private readonly enqueue = enqueueThinkzapInboundJob) {}

  async handle(event: StatusCallbackEvent): Promise<void> {
    if (!zApiProgressKindOf(event.status)) return

    const ids = Array.isArray(event.ids) ? event.ids : []
    const traceKey = randomUUID()
    // Um job por mensagem: o corpo carrega só o id dele, e o `jobId` dedupe o reenvio.
    for (const providerMessageId of ids) {
      await this.enqueue(
        {
          source: 'z-api-status',
          type: this.eventType,
          body: { ...event, ids: [providerMessageId] },
          traceKey,
        },
        { jobId: zApiStatusJobId(event.status, providerMessageId) },
      )
    }
  }
}
