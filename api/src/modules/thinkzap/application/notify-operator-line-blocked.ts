import type { BitrixClient } from '@/shared/infra/clients/bitrix.client'
import { createWorkerSourceLogger } from '@/shared/infra/logger'
import {
  DEFAULT_NOTICE_LOCALE,
  type NoticeLocale,
} from '@/modules/thinkzap/domain/notices/notice-locale'
import { openChannelNotices } from '@/modules/thinkzap/domain/notices/open-channel-notices'
import {
  describeSystemNoticeAttempts,
  postOpenChannelSystemNotice,
} from './post-open-channel-system-notice'

const log = createWorkerSourceLogger('bitrix')

export type LineBlockedNoticeOutcome =
  | { posted: true; method: string; bitrixMessageId: string }
  /** O que **cada** tentativa respondeu — é o que diz o que corrigir. */
  | { posted: false; reason: string }

/**
 * Avisa o operador, no chat do canal aberto, que a mensagem não saiu porque a linha
 * está sem assinatura ativa.
 *
 * Sem isto o envio some em silêncio: o job falha só no log do servidor e o operador
 * vê a mensagem sem confirmação de entrega, sem saber que a causa é a assinatura.
 *
 * Vai como mensagem de sistema pelo mesmo caminho do aviso de limite diário: o bot do
 * conector não é participante da sessão de canal aberto, e o Bitrix recusa o
 * `imbot.message.add` direto. O texto fala em "ferramenta pausada" e manda o
 * operador ao painel, sem falar em cobrança.
 *
 * Nunca lança: o job vai falhar de qualquer modo, e perder o aviso não pode trocar
 * esse erro por outro.
 */
export async function notifyOperatorLineBlocked(
  bitrixClient: BitrixClient,
  botId: number,
  bitrixChatId: string,
  locale: NoticeLocale = DEFAULT_NOTICE_LOCALE,
): Promise<LineBlockedNoticeOutcome> {
  try {
    const outcome = await postOpenChannelSystemNotice(bitrixClient, {
      botId,
      bitrixChatId,
      text: openChannelNotices(locale).lineBlocked,
    })

    if (outcome.posted) {
      log.info(
        {
          bitrixChatId,
          botId,
          method: outcome.method,
          lineBlockedNoticeSent: true,
        },
        'Operator notified about line without active subscription',
      )
      return {
        posted: true,
        method: outcome.method,
        bitrixMessageId: outcome.bitrixMessageId,
      }
    }

    const reason = describeSystemNoticeAttempts(outcome.attempts)
    log.warn(
      { bitrixChatId, botId, attempts: outcome.attempts },
      'Nenhum método do Bitrix aceitou o aviso de linha sem assinatura',
    )
    return { posted: false, reason }
  } catch (err) {
    log.warn(
      { bitrixChatId, botId, err },
      'Falha ao avisar o operador sobre linha sem assinatura',
    )
    return { posted: false, reason: (err as Error).message }
  }
}
