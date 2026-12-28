import { describe, expect, it, vi } from 'vitest'
import {
  ReceivedMessageHandler,
  resolveZApiInboundJobId,
  resolveZApiReactionJobId,
} from './received-message.handler'
import { apiLogger } from '@/shared/infra/logger'
import type { ReceivedMessageEvent } from './z-api'

const { enqueueMock } = vi.hoisted(() => ({
  enqueueMock: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/queue/thinkzap-inbound.queue', () => ({
  enqueueThinkzapInboundJob: enqueueMock,
}))

vi.mock('@/shared/infra/logger', () => ({
  apiLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}))

function baseEvent(overrides: Partial<ReceivedMessageEvent> = {}) {
  return {
    fromMe: false,
    isEdit: false,
    notification: '',
    messageId: 'MSG-1',
    editMessageId: '',
    instanceId: 'INST-1',
    phone: '5511999999999',
    isGroup: false,
    ...overrides,
  } as ReceivedMessageEvent
}

describe('resolveZApiInboundJobId', () => {
  it('mesmo messageId em evento de envio gera o mesmo jobId em duas chamadas', () => {
    const event = baseEvent()
    expect(resolveZApiInboundJobId(event)).toBe(
      resolveZApiInboundJobId(baseEvent()),
    )
    expect(resolveZApiInboundJobId(event)).toBe('zapi-MSG-1')
  })

  it('evento de envio e evento de edição da mesma mensagem geram jobId diferentes', () => {
    const sent = baseEvent({ messageId: 'MSG-1' })
    const edited = baseEvent({
      isEdit: true,
      messageId: 'MSG-1',
      editMessageId: 'MSG-1',
    })

    expect(resolveZApiInboundJobId(sent)).not.toBe(
      resolveZApiInboundJobId(edited),
    )
  })

  it('evento REVOKE gera jobId diferente do evento de envio original', () => {
    const sent = baseEvent({ messageId: 'MSG-1' })
    const revoked = baseEvent({ messageId: 'MSG-1', notification: 'REVOKE' })

    expect(resolveZApiInboundJobId(sent)).not.toBe(
      resolveZApiInboundJobId(revoked),
    )
  })

  it('nenhuma chave gerada contém ":"', () => {
    const cases = [
      baseEvent({ messageId: 'MSG-1' }),
      baseEvent({ isEdit: true, editMessageId: 'MSG-1' }),
      baseEvent({ messageId: 'MSG-1', notification: 'REVOKE' }),
    ]
    for (const event of cases) {
      expect(resolveZApiInboundJobId(event)).not.toContain(':')
    }
  })
})

describe('ReceivedMessageHandler', () => {
  it('enfileira com jobId determinístico derivado do evento', async () => {
    enqueueMock.mockClear()
    const handler = new ReceivedMessageHandler()
    const event = baseEvent({ messageId: 'MSG-1' })

    await handler.handle(event)

    expect(enqueueMock).toHaveBeenCalledTimes(1)
    const [, opts] = enqueueMock.mock.calls[0] as [unknown, { jobId: string }]
    expect(opts.jobId).toBe('zapi-MSG-1')
  })
})

describe('ReceivedMessageHandler (enviadas pelo próprio número)', () => {
  it('descarta a enviada pela API sem enfileirar', async () => {
    enqueueMock.mockClear()

    await new ReceivedMessageHandler().handle(
      baseEvent({ fromMe: true, fromApi: true }),
    )

    expect(enqueueMock).not.toHaveBeenCalled()
  })

  it('enfileira a enviada pelo aparelho com tipo e jobId próprios', async () => {
    enqueueMock.mockClear()

    await new ReceivedMessageHandler().handle(
      baseEvent({ fromMe: true, fromApi: false, messageId: 'MSG-9' }),
    )

    expect(enqueueMock).toHaveBeenCalledTimes(1)
    const [job, opts] = enqueueMock.mock.calls[0] as [
      { source: string; type: string },
      { jobId: string },
    ]
    expect(job).toMatchObject({ source: 'z-api', type: 'sent-by-me' })
    expect(opts.jobId).toBe('zapi-me-MSG-9')
  })

  it('edição e remoção do aparelho não colidem com as do contato', () => {
    const edit = { isEdit: true, editMessageId: 'MSG-1' }
    const revoke = { notification: 'REVOKE', messageId: 'MSG-1' }

    expect(resolveZApiInboundJobId(baseEvent({ fromMe: true, ...edit }))).toBe(
      'zapi-me-edit-MSG-1',
    )
    expect(
      resolveZApiInboundJobId(baseEvent({ fromMe: true, ...revoke })),
    ).toBe('zapi-me-revoke-MSG-1')
    expect(resolveZApiInboundJobId(baseEvent(edit))).toBe('zapi-edit-MSG-1')
  })

  it('mensagem do contato segue com tipo de recebida', async () => {
    enqueueMock.mockClear()

    await new ReceivedMessageHandler().handle(baseEvent())

    const [job] = enqueueMock.mock.calls[0] as [{ type: string }]
    expect(job.type).toBe('received-message')
  })
})

function reactionEvent(
  value: string,
  overrides: Partial<ReceivedMessageEvent> = {},
) {
  return baseEvent({
    messageId: 'REACT-1',
    reaction: {
      value,
      time: 1700000000,
      reactionBy: '5511999999999',
      referencedMessage: {
        messageId: 'MSG-1',
        fromMe: true,
        phone: '5511999999999',
        participant: '',
      },
    },
    ...overrides,
  })
}

describe('ReceivedMessageHandler (reações)', () => {
  it('reação do contato entra na fila com tipo próprio, não como mensagem recebida', async () => {
    enqueueMock.mockClear()

    await new ReceivedMessageHandler().handle(reactionEvent('👍'))

    expect(enqueueMock).toHaveBeenCalledTimes(1)
    const [job, opts] = enqueueMock.mock.calls[0] as [
      { source: string; type: string },
      { jobId: string },
    ]
    expect(job).toMatchObject({ source: 'z-api', type: 'reaction' })
    expect(opts.jobId).toBe(resolveZApiReactionJobId(reactionEvent('👍')))
  })

  it('reação removida (valor vazio) também entra na fila', async () => {
    enqueueMock.mockClear()

    await new ReceivedMessageHandler().handle(reactionEvent(''))

    expect(enqueueMock).toHaveBeenCalledTimes(1)
    const [job] = enqueueMock.mock.calls[0] as [{ type: string }]
    expect(job.type).toBe('reaction')
  })

  it('reação feita pelo próprio aparelho é descartada sem enfileirar, e não vira espelhamento', async () => {
    enqueueMock.mockClear()

    await new ReceivedMessageHandler().handle(
      reactionEvent('👍', { fromMe: true, fromApi: false }),
    )

    expect(enqueueMock).not.toHaveBeenCalled()
  })

  it('mensagem comum não é tratada como reação', async () => {
    enqueueMock.mockClear()

    await new ReceivedMessageHandler().handle(baseEvent())

    const [job] = enqueueMock.mock.calls[0] as [{ type: string }]
    expect(job.type).toBe('received-message')
  })
})

describe('resolveZApiReactionJobId', () => {
  it('reentrega idêntica gera o mesmo jobId', () => {
    expect(resolveZApiReactionJobId(reactionEvent('👍'))).toBe(
      resolveZApiReactionJobId(reactionEvent('👍')),
    )
  })

  it('trocar a reação (mesmo messageId) gera jobId diferente', () => {
    expect(resolveZApiReactionJobId(reactionEvent('👍'))).not.toBe(
      resolveZApiReactionJobId(reactionEvent('❤️')),
    )
  })

  it('👍 → ❤️ → 👍 em horários diferentes não colapsa o terceiro evento', () => {
    const at = (time: number) =>
      reactionEvent('👍', {
        reaction: {
          value: '👍',
          time,
          reactionBy: '5511999999999',
          referencedMessage: {
            messageId: 'MSG-1',
            fromMe: true,
            phone: '5511999999999',
            participant: '',
          },
        },
      })

    expect(resolveZApiReactionJobId(at(1))).not.toBe(
      resolveZApiReactionJobId(at(3)),
    )
  })

  it('reação removida e reação aplicada geram jobId diferentes, sem ":"', () => {
    const removed = resolveZApiReactionJobId(reactionEvent(''))

    expect(removed).not.toBe(resolveZApiReactionJobId(reactionEvent('👍')))
    expect(removed).not.toContain(':')
    expect(resolveZApiReactionJobId(reactionEvent('👍'))).not.toContain(':')
  })
})

describe('avisos de ligação', () => {
  const event = (notification: string, fromMe = false) =>
    baseEvent({
      notification,
      fromMe,
      callId: 'CALL-1',
      callRecordingUrl: 'https://x.test/a.mp3',
    })

  it.each([
    ['CALL_ENDED', false],
    ['CALL_ENDED', true],
    ['CALL_MISSED', false],
  ])('%s (fromMe=%s) vira job próprio', async (notification, fromMe) => {
    enqueueMock.mockClear()

    await new ReceivedMessageHandler().handle(event(notification, fromMe))

    expect(enqueueMock).toHaveBeenCalledTimes(1)
    expect(enqueueMock.mock.calls[0]![0]).toMatchObject({
      source: 'z-api',
      type: 'call-event',
    })
    expect(enqueueMock.mock.calls[0]![1]).toEqual({
      jobId: `zapi-call-CALL-1-${notification}`,
      delay: 30_000,
      attempts: 7,
      backoff: { type: 'exponential', delay: 60_000 },
    })
  })

  it('o link da gravação não vai para o log', async () => {
    vi.mocked(apiLogger.info).mockClear()

    await new ReceivedMessageHandler().handle(event('CALL_ENDED'))

    expect(JSON.stringify(vi.mocked(apiLogger.info).mock.calls)).not.toContain(
      'x.test',
    )
  })

  it('CALL_RECEIVED segue no fluxo de mensagem', async () => {
    enqueueMock.mockClear()

    await new ReceivedMessageHandler().handle(event('CALL_RECEIVED'))

    expect(enqueueMock.mock.calls[0]![0]).toMatchObject({
      type: 'received-message',
    })
  })
})
