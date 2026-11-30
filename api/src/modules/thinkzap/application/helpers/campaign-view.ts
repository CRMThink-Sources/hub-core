import { sharedSendPhrases } from '@/modules/thinkzap/domain/notices/send-comment'
import type { NoticeLocale } from '@/modules/thinkzap/domain/notices/notice-locale'
import { parseSmsSenderCode } from '@/modules/thinkzap/application/helpers/sms-sender-code'
import { describeSendFailure } from '@/modules/thinkzap/application/helpers/send-failure'
import type {
  CampaignCounts,
  CampaignFailureReason,
} from '@/modules/thinkzap/infra/persistence/repositories/prisma-campaign.repository'

/**
 * Peças comuns da lista e do detalhe da aba Campanhas: como o repositório entrega as
 * contagens e como a tela as apresenta. Num lugar só para os dois nunca contarem a
 * mesma campanha de dois jeitos.
 */

/**
 * O andamento como a tela mostra. **Enviados** é tudo que o provedor aceitou (inclui o
 * que já foi entregue e lido) e **Entregues** inclui os lidos: são os números que fecham
 * com o funil, `total >= enviados >= entregues >= lidos`.
 */
export type CampaignProgress = {
  total: number
  waiting: number
  sent: number
  delivered: number
  read: number
  failed: number
  /** Sem confirmação: o provedor não respondeu se a mensagem saiu. */
  unknown: number
}

export function presentCounts(counts: CampaignCounts): CampaignProgress {
  return {
    total: counts.total,
    waiting: counts.waiting,
    sent: counts.sent + counts.delivered + counts.read,
    delivered: counts.delivered + counts.read,
    read: counts.read,
    failed: counts.failed,
    unknown: counts.unknown,
  }
}

export type CampaignTemplate = { name: string; language: string }

/**
 * O template que o `CODE` do sender declara; `null` em sender de linha (texto livre,
 * Z-API) ou em `CODE` que não é nosso (prefixo diferente do configurado).
 */
export function templateOfSender(
  senderCode: string | null,
): CampaignTemplate | null {
  if (!senderCode) return null
  const parsed = parseSmsSenderCode(senderCode)
  if (parsed?.kind !== 'template') return null
  return { name: parsed.templateName, language: parsed.language }
}

/**
 * O motivo de um grupo de falhas, no idioma da instalação. Falha sem código nem texto
 * (a fila desistiu sem recusa do provedor) vira a frase de "motivo não informado", e
 * nunca texto vazio nem erro cru.
 */
export function describeFailureGroup(
  group: CampaignFailureReason,
  locale: NoticeLocale,
): string {
  const unreported = sharedSendPhrases(locale).unreportedReason
  if (group.code === null && group.reason === null) return unreported

  const described = describeSendFailure(locale)({
    destination: '',
    status: 'SENT',
    // Marca "recusada pelo provedor": é o que faz `describeSendFailure` ler o código.
    rejectedAt: new Date(0),
    lastError: null,
    failureCode: group.code,
    failureReason: group.reason,
    deliveredAt: null,
    readAt: null,
  }).trim()

  return described !== '' ? described : unreported
}
