import {
  metaMessageIdOf,
  type HubMessageStateItem,
} from '@/modules/thinkzap/domain/interfaces/hubmessage-events.interface'
import type {
  PrismaWidgetOutboxRepository,
  WidgetOutboxRecord,
} from '@/modules/thinkzap/infra/persistence/repositories/prisma-widget-outbox.repository'

/**
 * Guarda o Wamid que o webhook de status trouxe. O envio só devolve o id da HubMessage,
 * então é aqui que o Wamid chega; o comentário do CRM o lê da row ao ser remontado.
 *
 * Falha na gravação não derruba o status: o Wamid é só informativo, e perder a entrega
 * ou a recusa por causa dele seria pior que o comentário sem a linha.
 */
export async function saveMetaMessageId(
  row: Pick<WidgetOutboxRecord, 'id' | 'metaMessageId'>,
  stateItem: HubMessageStateItem | undefined,
  outbox: Pick<PrismaWidgetOutboxRepository, 'saveMetaMessageId'>,
): Promise<void> {
  const wamid = metaMessageIdOf(stateItem)
  if (!wamid || row.metaMessageId === wamid) return
  await outbox.saveMetaMessageId(row.id, wamid).catch(() => undefined)
}
