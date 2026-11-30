import { describe, expect, it, vi } from 'vitest'
import { StatusCallbackHandler } from './status-callback.handler'

const event = (overrides: Record<string, unknown> = {}) =>
  ({
    instanceId: 'Z-1',
    status: 'RECEIVED',
    ids: ['msg-1'],
    momment: 1796062606000,
    phoneDevice: 54,
    phone: '127972912676964@lid',
    type: 'MessageStatusCallback',
    isGroup: false,
    ...overrides,
  }) as never

function setup() {
  const enqueue = vi.fn().mockResolvedValue(undefined)
  return { handler: new StatusCallbackHandler(enqueue), enqueue }
}

describe('StatusCallbackHandler', () => {
  it('continua registrado para MessageStatusCallback', () => {
    expect(setup().handler.eventType).toBe('MessageStatusCallback')
  })

  it('RECEIVED vai para a fila com o id da mensagem no jobId', async () => {
    const t = setup()

    await t.handler.handle(event())

    expect(t.enqueue).toHaveBeenCalledTimes(1)
    const [job, opts] = t.enqueue.mock.calls[0] as [
      { source: string; body: { ids: string[]; status: string } },
      { jobId: string },
    ]
    expect(job.source).toBe('z-api-status')
    expect(job.body.ids).toEqual(['msg-1'])
    expect(job.body.status).toBe('RECEIVED')
    expect(opts.jobId).toBe('zapi-status-RECEIVED-msg-1')
  })

  it('READ e PLAYED também entram na fila', async () => {
    const t = setup()

    await t.handler.handle(event({ status: 'READ' }))
    await t.handler.handle(event({ status: 'PLAYED' }))

    expect(t.enqueue).toHaveBeenCalledTimes(2)
  })

  it('um job por id, com o corpo carregando só o dele', async () => {
    const t = setup()

    await t.handler.handle(event({ ids: ['a', 'b'] }))

    expect(t.enqueue).toHaveBeenCalledTimes(2)
    const bodies = t.enqueue.mock.calls.map(
      call => (call[0] as { body: { ids: string[] } }).body.ids,
    )
    expect(bodies).toEqual([['a'], ['b']])
  })

  /**
   * A regressão que tirou o reparo do canal aberto: um `SENT` chegando antes do
   * `chat_id` abria uma segunda conversa. O `SENT` não faz nada.
   */
  it('SENT e READ_BY_ME são reconhecidos e descartados', async () => {
    const t = setup()

    await t.handler.handle(event({ status: 'SENT' }))
    await t.handler.handle(event({ status: 'READ_BY_ME' }))

    expect(t.enqueue).not.toHaveBeenCalled()
  })

  it('falha ao enfileirar propaga, para a Z-API reenviar o webhook', async () => {
    const t = setup()
    t.enqueue.mockRejectedValue(new Error('redis fora'))

    await expect(t.handler.handle(event())).rejects.toThrow('redis fora')
  })

  it('evento sem ids não quebra', async () => {
    const t = setup()

    await expect(
      t.handler.handle(event({ ids: undefined })),
    ).resolves.toBeUndefined()
    expect(t.enqueue).not.toHaveBeenCalled()
  })
})
