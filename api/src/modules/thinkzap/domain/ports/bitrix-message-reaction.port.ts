/**
 * Desfecho de aplicar ou remover uma reação no Bitrix.
 *
 * `ok: false` é **recusa do Bitrix** (corpo com `error`, ou `result` diferente de `true`),
 * e não falha de transporte: o Bitrix responde HTTP 200 mesmo recusando, então quem chama
 * precisa distinguir "recusou" de "não consegui falar com ele". Falha de transporte sobe
 * como exceção.
 */
export type BitrixReactionOutcome =
  | { ok: true }
  | { ok: false; reason: string; bitrixResponse: unknown }

/** Reação de um bot a uma mensagem do chat do Bitrix. */
export interface BitrixMessageReactionPort {
  add(params: {
    botId: number
    bitrixMessageId: string
    reaction: string
  }): Promise<BitrixReactionOutcome>

  remove(params: {
    botId: number
    bitrixMessageId: string
    reaction: string
  }): Promise<BitrixReactionOutcome>
}
