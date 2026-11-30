import {
  isCampaignSend,
  isTrackedSend,
} from '@/modules/thinkzap/domain/send-notice'
import type { PrismaWidgetOutboxRepository } from '@/modules/thinkzap/infra/persistence/repositories/prisma-widget-outbox.repository'

export type ZApiProgressKind = 'delivered' | 'read'

export type ZApiProgressResult =
  | 'recorded'
  /** Destinatário de campanha: gravado, sem publicar aviso. */
  | 'recorded-campaign'
  | 'duplicate'
  | 'row-missing'
  /** Existe, mas não é envio rastreado (operador, bot): nada a gravar. */
  | 'untracked'
  /** Status que não é entrega nem leitura (SENT, READ_BY_ME...). */
  | 'ignored'

/**
 * `RECEIVED` -> delivered; `READ` e `PLAYED` -> read; qualquer outro status -> null.
 *
 * `SENT` fica de fora porque o aceite já é gravado pelo worker de envio (`sent_at`).
 * `READ_BY_ME` também: é o operador lendo no celular, não o contato.
 */
export function zApiProgressKindOf(
  status: string | undefined,
): ZApiProgressKind | null {
  switch (status) {
    case 'RECEIVED':
      return 'delivered'
    case 'READ':
    case 'PLAYED':
      return 'read'
    default:
      return null
  }
}

/** Antes disto o valor está em unidade errada; depois de amanhã, o relógio do provider. */
const EARLIEST_PLAUSIBLE_MS = Date.UTC(2020, 0, 1)
const MAX_FUTURE_SKEW_MS = 86_400_000

/**
 * `moment` da Z-API vem em milissegundos, mas aceita segundos também (valor pequeno
 * demais para ser milissegundo). Fora da janela plausível vira `null` e o chamador usa
 * o relógio: um horário absurdo na tela é pior que alguns segundos de diferença.
 */
export function zApiMomentOf(
  moment: number | undefined,
  now: Date,
): Date | null {
  if (typeof moment !== 'number' || !Number.isFinite(moment)) return null
  const ms = moment < 1e11 ? moment * 1000 : moment
  if (ms < EARLIEST_PLAUSIBLE_MS) return null
  if (ms > now.getTime() + MAX_FUTURE_SKEW_MS) return null
  return new Date(ms)
}

/**
 * Esperas entre as tentativas de achar a row. O `RECEIVED` chega ~1s depois do `SENT`,
 * e o worker de envio só grava o id do provider ao fim da chamada: o evento pode vencer
 * a gravação. Mesma escala do canal oficial; a maioria dos status é de mensagem que
 * nunca passou pelo outbox (operador, bot), e cada tentativa a mais é um job inútil.
 */
export const ZAPI_PROGRESS_RETRY_DELAYS_MS = [10_000, 60_000] as const

/**
 * Grava na row do outbox a entrega ou a leitura que a Z-API informou e agenda a
 * atualização do aviso do envio no CRM.
 *
 * Leitura sem entrega prévia (o `RECEIVED` pode chegar depois, ou se perder) também
 * preenche a entrega, com o mesmo horário: quem leu, recebeu.
 *
 * Campanha grava o horário (a aba Campanhas lê daqui) e **não publica**: publicar cria
 * o aviso no CRM e a campanha não tem registro nem operador. O mesmo vale para envio
 * fora dos rastreados (`untracked`): fica sem gravação, como no canal oficial.
 *
 * Publica também na repetição (`duplicate`): se a primeira gravação perdeu a
 * publicação, a reentrega a recupera, e a publicação é idempotente.
 */
export async function recordZApiDeliveryProgress(
  input: {
    instanceId: string
    providerMessageId: string
    status: string | undefined
    moment: number | undefined
  },
  deps: {
    outbox: Pick<
      PrismaWidgetOutboxRepository,
      'findByProviderMessageId' | 'markDelivered' | 'markRead'
    >
    publish: (outboxId: string) => Promise<void>
    now: () => Date
  },
): Promise<ZApiProgressResult> {
  const kind = zApiProgressKindOf(input.status)
  if (!kind) return 'ignored'

  const row = await deps.outbox.findByProviderMessageId(
    input.instanceId,
    input.providerMessageId,
  )
  if (!row) return 'row-missing'

  const campaign = isCampaignSend(row)
  if (!campaign && !isTrackedSend(row)) return 'untracked'

  const now = deps.now()
  const at = zApiMomentOf(input.moment, now) ?? now

  const deliveredNow = await deps.outbox.markDelivered(row.id, at)
  const readNow =
    kind === 'read' ? await deps.outbox.markRead(row.id, at) : false
  const recorded = deliveredNow || readNow

  if (campaign) return recorded ? 'recorded-campaign' : 'duplicate'
  await deps.publish(row.id)
  return recorded ? 'recorded' : 'duplicate'
}
