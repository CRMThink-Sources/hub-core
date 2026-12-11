import type { BitrixClient } from '@/shared/infra/clients/bitrix.client'
import type {
  BitrixMessageReactionPort,
  BitrixReactionOutcome,
} from '@/modules/thinkzap/domain/ports/bitrix-message-reaction.port'

/**
 * Corpo de `imbot.v2.Chat.Message.Reaction.add/delete`. A doc mostra `result: true`, mas
 * descreve o retorno também como `result.result`, então os dois formatos são aceitos.
 * O Bitrix recusa com **HTTP 200 + `error`**, e `BitrixClient.callMethod` só lança em
 * falha de transporte.
 */
type ReactionResponse = {
  result?: boolean | { result?: boolean }
  error?: string
  error_description?: string
}

/**
 * Reação do bot do ThinkZap a uma mensagem do chat do canal aberto.
 *
 * Medido em portal real: funciona **sem o bot ser participante do chat**, ao contrário do
 * `imbot.message.add`, que o Bitrix recusa com `CANCELED` nesse cenário. A autenticação é
 * a do app (OAuth), então não envia `botToken`.
 */
export class BitrixMessageReactionAdapter implements BitrixMessageReactionPort {
  constructor(private readonly bitrixClient: BitrixClient) {}

  add(params: {
    botId: number
    bitrixMessageId: string
    reaction: string
  }): Promise<BitrixReactionOutcome> {
    return this.call('imbot.v2.Chat.Message.Reaction.add', params)
  }

  remove(params: {
    botId: number
    bitrixMessageId: string
    reaction: string
  }): Promise<BitrixReactionOutcome> {
    return this.call('imbot.v2.Chat.Message.Reaction.delete', params)
  }

  private async call(
    method: string,
    params: { botId: number; bitrixMessageId: string; reaction: string },
  ): Promise<BitrixReactionOutcome> {
    const messageId = Number(params.bitrixMessageId)

    // O Bitrix pede inteiro. Id não numérico nunca chegaria a uma chamada válida, e
    // mandar `NaN` produziria um erro opaco do lado dele.
    if (!Number.isInteger(messageId) || messageId <= 0) {
      return {
        ok: false,
        reason: `bitrixMessageId inválido: "${params.bitrixMessageId}"`,
        bitrixResponse: null,
      }
    }

    const response = await this.bitrixClient.callMethod<ReactionResponse>(
      method,
      {
        botId: params.botId,
        messageId,
        reaction: params.reaction,
      },
    )

    if (isAccepted(response)) return { ok: true }

    return {
      ok: false,
      reason:
        response?.error_description ??
        response?.error ??
        `resposta sem confirmação: ${JSON.stringify(response)}`,
      bitrixResponse: response,
    }
  }
}

function isAccepted(response: ReactionResponse | undefined): boolean {
  if (!response || response.error) return false

  const { result } = response
  return (
    result === true || (typeof result === 'object' && result?.result === true)
  )
}
