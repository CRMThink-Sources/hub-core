import { thinkzapAppCodeId } from '@/shared/app-catalog/app-catalog'
import { createWorkerSourceLogger } from '@/shared/infra/logger'
import type { ReceivedMessageEvent } from '@/shared/infra/handlers/z-api/z-api'
import type { PrismaThinkzapMessageRepository } from '@/modules/thinkzap/infra/persistence/repositories/prisma-thinkzap-message.repository'
import type { GetInstanceRepository } from '@/modules/thinkzap/domain/repositories/get-instance.repository'
import type {
  BitrixMessageReactionPort,
  BitrixReactionOutcome,
} from '@/modules/thinkzap/domain/ports/bitrix-message-reaction.port'
import {
  noopJobLog,
  type AppendJobLog,
} from '@/modules/thinkzap/domain/ports/job-log.port'
import type {
  ResolveSettingsInput,
  ResolvedLineByProvider,
} from './helpers/resolve-settings-by-instance-id'
import { mapWhatsappReactionToBitrix } from './map-whatsapp-reaction-to-bitrix'

const log = createWorkerSourceLogger('z-api')

/**
 * O que a reação precisa do Bitrix, já montado para o portal da linha: a porta de
 * reação, o `botId` (resolvido sob demanda, com o cache do bot) e o endereço do portal
 * para o log. `null` na abertura = sem instalação, credencial ou domínio.
 */
export type ReactionBitrixSession = {
  domainName: string
  reactions: BitrixMessageReactionPort
  resolveBotId(): Promise<number>
}

export type ReplicateZApiReactionDeps = {
  instanceRepo: Pick<GetInstanceRepository, 'getInstanceByInstanceId'>
  findLine: (
    input: ResolveSettingsInput,
  ) => Promise<ResolvedLineByProvider | null>
  messageRepo: Pick<
    PrismaThinkzapMessageRepository,
    'findByProviderMessageId' | 'updateBitrixReaction'
  >
  openBitrixSession: (domainId: string) => Promise<ReactionBitrixSession | null>
}

/**
 * Replica no chat do canal aberto a reação que o contato fez a uma mensagem no WhatsApp
 * (linha Z-API, conversa 1:1).
 *
 * **Todo desfecho "não replicou" termina sem lançar**, com linha na aba Logs do job: o
 * evento é um aceno, e retentar não muda uma mensagem desconhecida, um emoji sem
 * equivalente ou uma recusa do Bitrix — e a reentrega só repetiria a reação. Quem lança
 * é a falha de **transporte** do Bitrix, que a fila pode retentar sem duplicar nada
 * (aplicar a mesma reação duas vezes termina no mesmo estado).
 *
 * Nunca reage "na mensagem mais próxima": sem o id exato da mensagem do Bitrix, não
 * replica. Reação na mensagem errada muda o que o operador entende.
 *
 * Troca de reação é `delete` da antiga + `add` da nova, usando o código guardado na linha
 * (`bitrixReaction`): o evento da Z-API traz só o valor atual, e o `delete` do Bitrix
 * exige o código aplicado.
 */
export class ReplicateZApiReactionToBitrix {
  constructor(private readonly deps: ReplicateZApiReactionDeps) {}

  async execute(
    event: ReceivedMessageEvent,
    context: { appendJobLog: AppendJobLog } = { appendJobLog: noopJobLog },
  ): Promise<void> {
    const { appendJobLog } = context
    const reaction = event.reaction
    const targetMessageId = reaction?.referencedMessage?.messageId

    const discard = async (motivo: string) => {
      log.info(
        {
          instanceId: event.instanceId,
          messageId: event.messageId,
          referencedMessageId: targetMessageId,
          reactionDiscarded: true,
          motivo,
        },
        'Reação do WhatsApp não replicada no Bitrix',
      )
      await appendJobLog(
        `Reação NÃO replicada: ${motivo} | instância=${event.instanceId} | ` +
          `mensagem reagida=${targetMessageId ?? '—'}. Job encerrado sem falha: ` +
          'retentar não muda o desfecho.',
      )
    }

    if (!reaction || !targetMessageId) {
      await discard('evento de reação sem a mensagem de referência')
      return
    }

    if (event.isGroup) {
      await discard(
        'reação em grupo não é replicada (o bot é um autor só, e reações de ' +
          'participantes diferentes se sobrescreveriam)',
      )
      return
    }

    const instance = await this.deps.instanceRepo.getInstanceByInstanceId(
      event.instanceId,
    )
    if (!instance || !instance.domainId) {
      await discard('instância ou domínio não encontrados')
      return
    }
    const { domainId } = instance

    const line = await this.deps.findLine({
      instanceId: event.instanceId,
      domainId,
      appCode: thinkzapAppCodeId(),
    })
    if (!line || line.entitlement !== 'active') {
      await discard(
        line
          ? `linha sem assinatura ativa (entitlement=${line.entitlement})`
          : 'nenhuma linha corresponde a esta instância',
      )
      return
    }

    const message = await this.deps.messageRepo.findByProviderMessageId(
      instance.id,
      targetMessageId,
    )
    if (!message) {
      await discard('mensagem reagida não encontrada no banco')
      return
    }
    if (!message.bitrixMessageId) {
      await discard(
        'mensagem reagida sem id no Bitrix (ex.: enviada por widget ou robô, ou ' +
          'recebida quando a consulta do id falhou)',
      )
      return
    }

    const bitrixMessageId = message.bitrixMessageId
    const previousCode = message.bitrixReaction
    const removing = reaction.value.trim() === ''

    if (removing) {
      if (!previousCode) {
        await discard(
          'o contato removeu uma reação que o sistema nunca aplicou, nada a remover',
        )
        return
      }
    }

    const newCode = removing
      ? null
      : mapWhatsappReactionToBitrix(reaction.value)
    if (!removing && !newCode) {
      await discard(`emoji sem equivalente no Bitrix (${reaction.value})`)
      return
    }
    if (newCode && newCode === previousCode) {
      await discard(`reação já aplicada (${newCode})`)
      return
    }

    const session = await this.deps.openBitrixSession(domainId)
    if (!session) {
      await discard(
        'sem instalação, credencial ou domínio para chamar o Bitrix',
      )
      return
    }
    const botId = await session.resolveBotId()

    // Troca: tira a antiga antes. Se o Bitrix recusar (ex.: já não estava lá), segue para
    // aplicar a nova — o objetivo é a nova ficar, não a antiga ter saído sem erro.
    let previousRemoved = false
    if (previousCode) {
      const removal = await session.reactions.remove({
        botId,
        bitrixMessageId,
        reaction: previousCode,
      })
      previousRemoved = removal.ok
      if (!removal.ok) {
        this.logRefusal(event, 'remover', previousCode, removal)
      }
    }

    if (removing) {
      if (previousRemoved) {
        await this.deps.messageRepo.updateBitrixReaction(message.id, null)
        await appendJobLog(
          `Reação REMOVIDA no Bitrix (${previousCode}) | domínio=${session.domainName} ` +
            `| mensagem Bitrix=${bitrixMessageId}.`,
        )
      } else {
        await appendJobLog(
          `Reação NÃO removida: o Bitrix recusou a remoção de ${previousCode} ` +
            `(mensagem Bitrix=${bitrixMessageId}). O código guardado foi mantido.`,
        )
      }
      return
    }

    const code = newCode as string
    const addition = await session.reactions.add({
      botId,
      bitrixMessageId,
      reaction: code,
    })

    if (addition.ok) {
      await this.deps.messageRepo.updateBitrixReaction(message.id, code)
      await appendJobLog(
        `Reação APLICADA no Bitrix (${code}${previousCode ? `, no lugar de ${previousCode}` : ''}) ` +
          `| domínio=${session.domainName} | mensagem Bitrix=${bitrixMessageId}.`,
      )
      return
    }

    this.logRefusal(event, 'aplicar', code, addition)
    // A antiga já saiu e a nova foi recusada: a mensagem está sem reação, e é isso que
    // o código guardado deve dizer.
    if (previousRemoved) {
      await this.deps.messageRepo.updateBitrixReaction(message.id, null)
    }
    await appendJobLog(
      `Reação NÃO aplicada: o Bitrix recusou ${code} (mensagem Bitrix=` +
        `${bitrixMessageId}): ${addition.reason}. Job encerrado sem ` +
        'falha: repetir a mesma chamada daria a mesma recusa.',
    )
  }

  private logRefusal(
    event: ReceivedMessageEvent,
    operation: 'aplicar' | 'remover',
    code: string,
    outcome: BitrixReactionOutcome,
  ): void {
    if (outcome.ok) return

    log.warn(
      {
        instanceId: event.instanceId,
        messageId: event.messageId,
        operation,
        reaction: code,
        reason: outcome.reason,
        bitrixResponse: outcome.bitrixResponse,
        reactionRefused: true,
      },
      'Bitrix recusou a reação',
    )
  }
}
