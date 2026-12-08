import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/config/env', () => ({
  env: {
    appCodes: { thinkzap: 'crmthink.thinkzap' },
    logLevel: 'silent',
    nodeEnv: 'test',
  },
}))

import {
  ReplicateZApiReactionToBitrix,
  type ReactionBitrixSession,
  type ReplicateZApiReactionDeps,
} from './replicate-z-api-reaction-to-bitrix.use-case'
import type { ReceivedMessageEvent } from '@/shared/infra/handlers/z-api/z-api'
import type { ThinkzapMessageRecord } from '@/modules/thinkzap/infra/persistence/repositories/prisma-thinkzap-message.repository'
import type {
  BitrixMessageReactionPort,
  BitrixReactionOutcome,
} from '@/modules/thinkzap/domain/ports/bitrix-message-reaction.port'
import type { Instance } from '@/modules/thinkzap/domain/entities/instance'
import type { ResolvedLineByProvider } from './helpers/resolve-settings-by-instance-id'

const OK: BitrixReactionOutcome = { ok: true }
const REFUSED: BitrixReactionOutcome = {
  ok: false,
  reason: 'CANCELED',
  bitrixResponse: { error: 'CANCELED' },
}

function makeEvent(
  value: string,
  overrides: Partial<ReceivedMessageEvent> = {},
): ReceivedMessageEvent {
  return {
    instanceId: 'INST-A',
    messageId: 'REACTION-EVT-1',
    phone: '5511999990000',
    isGroup: false,
    fromMe: false,
    reaction: {
      value,
      time: 1,
      reactionBy: '5511999990000',
      referencedMessage: {
        messageId: 'WA-MSG-1',
        fromMe: true,
        phone: '5511999990000',
        participant: '',
      },
    },
    ...overrides,
  } as ReceivedMessageEvent
}

function makeMessage(
  overrides: Partial<ThinkzapMessageRecord> = {},
): ThinkzapMessageRecord {
  return {
    id: 'msg-row-1',
    instanceId: 'instance-db-1',
    source: 'BITRIX',
    providerMessageId: 'WA-MSG-1',
    bitrixMessageId: '900',
    bitrixChatId: '55',
    type: 'TEXT',
    text: 'oi',
    fileName: null,
    chatId: null,
    bitrixUserId: null,
    bitrixReaction: null,
    createdAt: new Date('2026-12-08T12:00:00Z'),
    ...overrides,
  }
}

function setup(
  options: {
    message?: ThinkzapMessageRecord | null
    instance?: Partial<Instance> | null
    line?: Partial<ResolvedLineByProvider> | null
    session?: boolean
    add?: BitrixReactionOutcome
    remove?: BitrixReactionOutcome
  } = {},
) {
  const reactions = {
    add: vi.fn<BitrixMessageReactionPort['add']>(() =>
      Promise.resolve(options.add ?? OK),
    ),
    remove: vi.fn<BitrixMessageReactionPort['remove']>(() =>
      Promise.resolve(options.remove ?? OK),
    ),
  }
  const session: ReactionBitrixSession = {
    domainName: 'portal.bitrix24.com.br',
    reactions,
    resolveBotId: () => Promise.resolve(7),
  }

  const instanceRepo = {
    getInstanceByInstanceId: vi.fn<
      ReplicateZApiReactionDeps['instanceRepo']['getInstanceByInstanceId']
    >(() =>
      Promise.resolve(
        options.instance === null
          ? null
          : ({
              id: 'instance-db-1',
              domainId: 'domain-1',
              instanceId: 'INST-A',
              ...options.instance,
            } as Instance),
      ),
    ),
  }
  const findLine = vi.fn<ReplicateZApiReactionDeps['findLine']>(() =>
    Promise.resolve(
      options.line === null
        ? null
        : ({
            entitlement: 'active',
            ...options.line,
          } as ResolvedLineByProvider),
    ),
  )
  const messageRepo = {
    findByProviderMessageId: vi.fn<
      ReplicateZApiReactionDeps['messageRepo']['findByProviderMessageId']
    >(() =>
      Promise.resolve(
        options.message === undefined ? makeMessage() : options.message,
      ),
    ),
    updateBitrixReaction: vi.fn<
      ReplicateZApiReactionDeps['messageRepo']['updateBitrixReaction']
    >(() => Promise.resolve()),
  }
  const openBitrixSession = vi.fn<
    ReplicateZApiReactionDeps['openBitrixSession']
  >(() => Promise.resolve(options.session === false ? null : session))
  const appendJobLog = vi.fn<(line: string) => Promise<void>>(() =>
    Promise.resolve(),
  )

  const useCase = new ReplicateZApiReactionToBitrix({
    instanceRepo,
    findLine,
    messageRepo,
    openBitrixSession,
  })

  return {
    useCase,
    reactions,
    messageRepo,
    openBitrixSession,
    findLine,
    appendJobLog,
    run: (event: ReceivedMessageEvent) =>
      useCase.execute(event, { appendJobLog }),
    logged: () => appendJobLog.mock.calls.map(c => c[0]).join('\n'),
  }
}

describe('ReplicateZApiReactionToBitrix', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('Reação do contato aparece na mensagem do Bitrix', () => {
    it('contato reage com 👍 a mensagem do operador: aplica `like` e guarda o código', async () => {
      const t = setup()

      await t.run(makeEvent('👍'))

      expect(t.messageRepo.findByProviderMessageId).toHaveBeenCalledWith(
        'instance-db-1',
        'WA-MSG-1',
      )
      expect(t.reactions.add).toHaveBeenCalledWith({
        botId: 7,
        bitrixMessageId: '900',
        reaction: 'like',
      })
      expect(t.reactions.remove).not.toHaveBeenCalled()
      expect(t.messageRepo.updateBitrixReaction).toHaveBeenCalledWith(
        'msg-row-1',
        'like',
      )
    })

    it('contato reage com ❤️ a mensagem que ele enviou: aplica `redHeart`', async () => {
      const t = setup({
        message: makeMessage({ source: 'ZAPI', bitrixMessageId: '901' }),
      })

      await t.run(makeEvent('❤️'))

      expect(t.reactions.add).toHaveBeenCalledWith({
        botId: 7,
        bitrixMessageId: '901',
        reaction: 'redHeart',
      })
    })
  })

  describe('Emoji do WhatsApp vira reação equivalente do Bitrix', () => {
    it('😂 vira `faceWithTearsOfJoy`', async () => {
      const t = setup()

      await t.run(makeEvent('😂'))

      expect(t.reactions.add).toHaveBeenCalledWith(
        expect.objectContaining({ reaction: 'faceWithTearsOfJoy' }),
      )
    })

    it('👍🏽 vira o mesmo `like` de 👍', async () => {
      const t = setup()

      await t.run(makeEvent('👍🏽'))

      expect(t.reactions.add).toHaveBeenCalledWith(
        expect.objectContaining({ reaction: 'like' }),
      )
    })

    it('emoji sem equivalente: não reage, não grava e registra o emoji', async () => {
      const t = setup()

      await t.run(makeEvent('🦄'))

      expect(t.reactions.add).not.toHaveBeenCalled()
      expect(t.openBitrixSession).not.toHaveBeenCalled()
      expect(t.messageRepo.updateBitrixReaction).not.toHaveBeenCalled()
      expect(t.logged()).toContain('🦄')
    })
  })

  describe('Trocar a reação substitui a anterior', () => {
    it('já havia 👍 e o contato reage com ❤️: remove `like`, aplica `redHeart`, nessa ordem', async () => {
      const t = setup({ message: makeMessage({ bitrixReaction: 'like' }) })

      await t.run(makeEvent('❤️'))

      expect(t.reactions.remove).toHaveBeenCalledWith({
        botId: 7,
        bitrixMessageId: '900',
        reaction: 'like',
      })
      expect(t.reactions.add).toHaveBeenCalledWith({
        botId: 7,
        bitrixMessageId: '900',
        reaction: 'redHeart',
      })
      const removeOrder = t.reactions.remove.mock.invocationCallOrder[0]
      const addOrder = t.reactions.add.mock.invocationCallOrder[0]
      expect(removeOrder).toBeLessThan(addOrder as number)
      expect(t.messageRepo.updateBitrixReaction).toHaveBeenCalledWith(
        'msg-row-1',
        'redHeart',
      )
    })

    it('reentrega da mesma reação: não chama o Bitrix', async () => {
      const t = setup({ message: makeMessage({ bitrixReaction: 'like' }) })

      await t.run(makeEvent('👍'))

      expect(t.reactions.add).not.toHaveBeenCalled()
      expect(t.reactions.remove).not.toHaveBeenCalled()
    })

    it('a remoção da antiga é recusada: ainda assim aplica a nova', async () => {
      const t = setup({
        message: makeMessage({ bitrixReaction: 'like' }),
        remove: REFUSED,
      })

      await t.run(makeEvent('❤️'))

      expect(t.reactions.add).toHaveBeenCalledWith(
        expect.objectContaining({ reaction: 'redHeart' }),
      )
      expect(t.messageRepo.updateBitrixReaction).toHaveBeenCalledWith(
        'msg-row-1',
        'redHeart',
      )
    })
  })

  describe('Remover a reação no WhatsApp a remove no Bitrix', () => {
    it('contato remove a reação: apaga `like` e limpa o código guardado', async () => {
      const t = setup({ message: makeMessage({ bitrixReaction: 'like' }) })

      await t.run(makeEvent(''))

      expect(t.reactions.remove).toHaveBeenCalledWith({
        botId: 7,
        bitrixMessageId: '900',
        reaction: 'like',
      })
      expect(t.reactions.add).not.toHaveBeenCalled()
      expect(t.messageRepo.updateBitrixReaction).toHaveBeenCalledWith(
        'msg-row-1',
        null,
      )
    })

    it('remoção de reação que nunca foi aplicada: não chama o Bitrix e não falha', async () => {
      const t = setup({ message: makeMessage({ bitrixReaction: null }) })

      await expect(t.run(makeEvent(''))).resolves.toBeUndefined()

      expect(t.openBitrixSession).not.toHaveBeenCalled()
      expect(t.reactions.remove).not.toHaveBeenCalled()
      expect(t.messageRepo.updateBitrixReaction).not.toHaveBeenCalled()
    })

    it('o Bitrix recusa a remoção: mantém o código guardado', async () => {
      const t = setup({
        message: makeMessage({ bitrixReaction: 'like' }),
        remove: REFUSED,
      })

      await t.run(makeEvent(''))

      expect(t.messageRepo.updateBitrixReaction).not.toHaveBeenCalled()
    })
  })

  describe('Reação que não pode ser replicada termina sem falha', () => {
    it('mensagem reagida desconhecida', async () => {
      const t = setup({ message: null })

      await expect(t.run(makeEvent('👍'))).resolves.toBeUndefined()

      expect(t.reactions.add).not.toHaveBeenCalled()
      expect(t.logged()).toContain('mensagem reagida não encontrada')
    })

    it('mensagem sem id do Bitrix: não reage em outra mensagem', async () => {
      const t = setup({ message: makeMessage({ bitrixMessageId: null }) })

      await expect(t.run(makeEvent('👍'))).resolves.toBeUndefined()

      expect(t.reactions.add).not.toHaveBeenCalled()
      expect(t.logged()).toContain('sem id no Bitrix')
    })

    it('reação em grupo: nem consulta o banco', async () => {
      const t = setup()

      await t.run(makeEvent('👍', { isGroup: true }))

      expect(t.messageRepo.findByProviderMessageId).not.toHaveBeenCalled()
      expect(t.reactions.add).not.toHaveBeenCalled()
      expect(t.logged()).toContain('grupo')
    })

    it('instância desconhecida: descarta sem lançar', async () => {
      const t = setup({ instance: null })

      await expect(t.run(makeEvent('👍'))).resolves.toBeUndefined()

      expect(t.reactions.add).not.toHaveBeenCalled()
    })

    it('linha inexistente: descarta sem lançar', async () => {
      const t = setup({ line: null })

      await expect(t.run(makeEvent('👍'))).resolves.toBeUndefined()

      expect(t.messageRepo.findByProviderMessageId).not.toHaveBeenCalled()
    })

    it('linha sem assinatura ativa: descarta sem lançar', async () => {
      const t = setup({ line: { entitlement: 'expired' } as never })

      await expect(t.run(makeEvent('👍'))).resolves.toBeUndefined()

      expect(t.messageRepo.findByProviderMessageId).not.toHaveBeenCalled()
      expect(t.logged()).toContain('assinatura ativa')
    })

    it('sem instalação ou credencial para chamar o Bitrix: descarta sem lançar', async () => {
      const t = setup({ session: false })

      await expect(t.run(makeEvent('👍'))).resolves.toBeUndefined()

      expect(t.reactions.add).not.toHaveBeenCalled()
    })

    it('evento sem mensagem de referência: descarta sem lançar', async () => {
      const t = setup()
      const event = makeEvent('👍')
      // Payload malformado: `referencedMessage` ausente.
      ;(event.reaction as { referencedMessage?: unknown }).referencedMessage =
        undefined

      await expect(t.run(event)).resolves.toBeUndefined()

      expect(t.messageRepo.findByProviderMessageId).not.toHaveBeenCalled()
    })
  })

  describe('Falha do Bitrix ao reagir não derruba o processamento', () => {
    it('o Bitrix recusa a reação: registra, não grava o código e não lança', async () => {
      const t = setup({ add: REFUSED })

      await expect(t.run(makeEvent('👍'))).resolves.toBeUndefined()

      expect(t.messageRepo.updateBitrixReaction).not.toHaveBeenCalled()
      expect(t.logged()).toContain('CANCELED')
    })

    it('remoção aceita e a nova recusada: o código guardado fica limpo', async () => {
      const t = setup({
        message: makeMessage({ bitrixReaction: 'like' }),
        add: REFUSED,
      })

      await t.run(makeEvent('❤️'))

      expect(t.messageRepo.updateBitrixReaction).toHaveBeenCalledTimes(1)
      expect(t.messageRepo.updateBitrixReaction).toHaveBeenCalledWith(
        'msg-row-1',
        null,
      )
    })

    it('falha de transporte sobe, para a fila retentar', async () => {
      const t = setup()
      t.reactions.add.mockRejectedValueOnce(new Error('Bitrix error: 502'))

      await expect(t.run(makeEvent('👍'))).rejects.toThrow('Bitrix error: 502')

      expect(t.messageRepo.updateBitrixReaction).not.toHaveBeenCalled()
    })
  })
})
