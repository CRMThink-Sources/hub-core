import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  record: vi.fn(),
  enqueue: vi.fn().mockResolvedValue(undefined),
  findInstance: vi.fn(),
}))

vi.mock(
  '@/modules/thinkzap/application/record-zapi-delivery-progress',
  async importOriginal => ({
    ...(await importOriginal<
      typeof import('@/modules/thinkzap/application/record-zapi-delivery-progress')
    >()),
    recordZApiDeliveryProgress: m.record,
  }),
)
vi.mock('@/queue/thinkzap-inbound.queue', () => ({
  enqueueThinkzapInboundJob: m.enqueue,
  zApiStatusJobId: (status: string, id: string, attempt = 0) =>
    attempt === 0
      ? `zapi-status-${status}-${id}`
      : `zapi-status-${status}-${id}-retry-${attempt}`,
}))
vi.mock('@/shared/infra/logger', () => ({
  createWorkerSourceLogger: () => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}))
vi.mock(
  '@/modules/thinkzap/infra/persistence/repositories/prisma-widget-outbox.repository',
  () => ({ PrismaWidgetOutboxRepository: class {} }),
)
vi.mock(
  '@/modules/thinkzap/infra/persistence/repositories/prisma-instance.repository',
  () => ({
    PrismaInstanceRepository: class {
      getInstanceByInstanceId = m.findInstance
    },
  }),
)
vi.mock('@/modules/thinkzap/main/make-send-notice-deps', () => ({
  makePublishSendState: () => vi.fn(),
}))

import { processZApiDeliveryStatus } from './z-api-status.processor'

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

const deps = (attempt?: number) => ({
  appendJobLog: vi.fn().mockResolvedValue(undefined),
  traceKey: 'trace-1',
  attempt,
})

describe('processZApiDeliveryStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Id da Z-API (`Z-1`) e UUID interno são valores diferentes, como em produção.
    m.findInstance.mockResolvedValue({ id: 'uuid-interno', instanceId: 'Z-1' })
  })

  it('busca a row pelo UUID interno da instância, não pelo id da Z-API', async () => {
    m.record.mockResolvedValue('recorded')

    await processZApiDeliveryStatus(event(), deps())

    expect(m.findInstance).toHaveBeenCalledWith('Z-1')
    expect(m.record).toHaveBeenCalledWith(
      expect.objectContaining({ instanceId: 'uuid-interno' }),
      expect.anything(),
    )
  })

  it('instância desconhecida é descartada sem gravar nem reenfileirar', async () => {
    m.findInstance.mockResolvedValue(null)

    await processZApiDeliveryStatus(event(), deps())

    expect(m.record).not.toHaveBeenCalled()
    expect(m.enqueue).not.toHaveBeenCalled()
  })

  it('lê o horário de `momment`, como a Z-API envia', async () => {
    m.record.mockResolvedValue('recorded')

    await processZApiDeliveryStatus(event(), deps())

    expect(m.record).toHaveBeenCalledWith(
      expect.objectContaining({
        instanceId: 'uuid-interno',
        providerMessageId: 'msg-1',
        status: 'RECEIVED',
        moment: 1796062606000,
      }),
      expect.anything(),
    )
    expect(m.enqueue).not.toHaveBeenCalled()
  })

  it('row ainda inexistente volta para a fila com 10s de espera', async () => {
    m.record.mockResolvedValue('row-missing')

    await processZApiDeliveryStatus(event(), deps(0))

    expect(m.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'z-api-status',
        attempt: 1,
        traceKey: 'trace-1',
      }),
      { jobId: 'zapi-status-RECEIVED-msg-1-retry-1', delay: 10_000 },
    )
  })

  it('segunda tentativa espera 60s', async () => {
    m.record.mockResolvedValue('row-missing')

    await processZApiDeliveryStatus(event(), deps(1))

    expect(m.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ attempt: 2 }),
      { jobId: 'zapi-status-RECEIVED-msg-1-retry-2', delay: 60_000 },
    )
  })

  it('esgotadas as tentativas, descarta sem enfileirar', async () => {
    m.record.mockResolvedValue('row-missing')

    await processZApiDeliveryStatus(event(), deps(2))

    expect(m.enqueue).not.toHaveBeenCalled()
  })

  it('só reenfileira o que não foi encontrado', async () => {
    m.record
      .mockResolvedValueOnce('recorded')
      .mockResolvedValueOnce('row-missing')

    await processZApiDeliveryStatus(event({ ids: ['a', 'b'] }), deps(0))

    expect(m.enqueue).toHaveBeenCalledTimes(1)
    expect(m.enqueue.mock.calls[0]?.[0]).toMatchObject({
      body: { ids: ['b'] },
    })
  })

  it('mensagem que não é rastreada não volta para a fila', async () => {
    m.record.mockResolvedValue('untracked')

    await processZApiDeliveryStatus(event(), deps(0))

    expect(m.enqueue).not.toHaveBeenCalled()
  })
})
