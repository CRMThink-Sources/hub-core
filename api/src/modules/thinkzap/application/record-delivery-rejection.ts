import type { HubMessageStateItem } from '@/modules/thinkzap/domain/interfaces/hubmessage-events.interface'
import {
  isCampaignSend,
  isTrackedSend,
} from '@/modules/thinkzap/domain/send-notice'
import type { PrismaWidgetOutboxRepository } from '@/modules/thinkzap/infra/persistence/repositories/prisma-widget-outbox.repository'
import {
  buildFailureText,
  readMetaErrorCode,
} from './describe-hubmessage-delivery-failure'
import { saveMetaMessageId } from './save-meta-message-id'

/**
 * Esperas entre as tentativas de achar a row. A recusa pode chegar antes de o worker
 * de envio gravar o `providerMessageId`; o backoff da fila (segundos) não cobre um
 * envio lento, por isso a escala vai até cinco minutos.
 */
export const REJECTION_RETRY_DELAYS_MS = [
  10_000, 30_000, 60_000, 120_000, 300_000,
] as const

/** Teto da coluna `failureReason`. */
const MAX_REASON_LENGTH = 2000

export type RejectionResult =
  | 'recorded'
  /** Destinatário de campanha: gravado, sem publicar aviso. */
  | 'recorded-campaign'
  | 'duplicate'
  | 'untracked'
  | 'row-missing'

/**
 * Grava na row do outbox a recusa que a Meta informou depois do aceite, e agenda o
 * aviso do envio.
 *
 * Publica também na repetição (`duplicate`): se a primeira gravação perdeu o aviso,
 * a reentrega o recupera. A publicação é idempotente (o aviso sai de `ensure` e o
 * alerta tem chave própria), então repetir não duplica nada.
 */
export async function recordDeliveryRejection(
  input: {
    instanceId: string
    providerMessageId: string
    stateItem: HubMessageStateItem | undefined
  },
  deps: {
    outbox: Pick<
      PrismaWidgetOutboxRepository,
      'findByProviderMessageId' | 'markRejected' | 'saveMetaMessageId'
    >
    publish: (outboxId: string) => Promise<void>
    now: () => Date
  },
): Promise<RejectionResult> {
  const row = await deps.outbox.findByProviderMessageId(
    input.instanceId,
    input.providerMessageId,
  )
  if (!row) return 'row-missing'
  /**
   * Campanha: grava a recusa (a aba Campanhas lê daqui) e **não publica**: o aviso vai
   * para o comentário do CRM e o sino, e a campanha não tem registro nem operador.
   */
  const campaign = isCampaignSend(row)
  if (!campaign && !isTrackedSend(row)) return 'untracked'

  await saveMetaMessageId(row, input.stateItem, deps.outbox)

  const recorded = await deps.outbox.markRejected(row.id, {
    code: readMetaErrorCode(input.stateItem) ?? null,
    reason: buildFailureText(input.stateItem).slice(0, MAX_REASON_LENGTH),
    at: deps.now(),
  })
  if (campaign) return recorded ? 'recorded-campaign' : 'duplicate'
  await deps.publish(row.id)
  return recorded ? 'recorded' : 'duplicate'
}
