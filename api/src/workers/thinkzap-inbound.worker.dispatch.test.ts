import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  captured: {
    fn: undefined as
      | undefined
      | ((job: unknown, token: string) => Promise<void>),
  },
  received: vi.fn().mockResolvedValue(undefined),
  update: vi.fn().mockResolvedValue(undefined),
  del: vi.fn().mockResolvedValue(undefined),
  status: vi.fn().mockResolvedValue(undefined),
  zapiStatus: vi.fn().mockResolvedValue(undefined),
  zapiReceived: vi.fn().mockResolvedValue(undefined),
  sentByMe: vi.fn().mockResolvedValue(undefined),
  reaction: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('bullmq', () => ({
  DelayedError: class DelayedError extends Error {},
  Worker: class {
    constructor(
      _name: string,
      fn: (job: unknown, token: string) => Promise<void>,
    ) {
      m.captured.fn = fn
    }
    on() {
      return this
    }
  },
}))
vi.mock('@/queue/redis-connection', () => ({ bullBaseOptions: {} }))
vi.mock('@/queue/thinkzap-inbound.queue', () => ({ THINKZAP_INBOUND: 'q' }))
vi.mock('./z-api-received-message.processor', () => ({
  processZApiReceivedMessage: m.zapiReceived,
}))
vi.mock('./z-api-sent-by-me.processor', () => ({
  processZApiSentByMeMessage: m.sentByMe,
}))
vi.mock('./z-api-reaction.processor', () => ({
  processZApiReaction: m.reaction,
}))
vi.mock('@/shared/infra/handlers/z-api/received-message.handler', () => ({
  ZAPI_SENT_BY_ME_JOB_TYPE: 'sent-by-me',
  ZAPI_REACTION_JOB_TYPE: 'reaction',
  ZAPI_CALL_EVENT_JOB_TYPE: 'call-event',
}))
vi.mock('./z-api-call-event.processor', () => ({
  processZApiCallEvent: vi.fn(),
}))
vi.mock('./hubmessage-received-message.processor', () => ({
  processHubMessageReceivedMessage: vi.fn(),
}))
vi.mock('./hubmessage-status.processor', () => ({
  processHubMessageDeliveryStatus: m.status,
}))
vi.mock('./z-api-status.processor', () => ({
  processZApiDeliveryStatus: m.zapiStatus,
}))
vi.mock('./bitrix-bot-event.processor', () => ({
  processBitrixBotEvent: vi.fn(),
}))
vi.mock('./bitrix-received-message.processor', () => ({
  processBitrixReceivedMessage: m.received,
}))
vi.mock('./bitrix-message-update.processor', () => ({
  processBitrixMessageUpdate: m.update,
}))
vi.mock('./bitrix-message-delete.processor', () => ({
  processBitrixMessageDelete: m.del,
}))
vi.mock('./thinkzap-connection-events.worker', () => ({}))
vi.mock('./thinkzap-line-connected-sync.worker', () => ({}))
vi.mock('./append-job-log', () => ({ makeAppendJobLog: () => vi.fn() }))
vi.mock('@/shared/infra/bitrix-limits/install-bitrix-limits', () => ({
  installBitrixLimits: vi.fn(),
}))
vi.mock('@/shared/infra/bitrix-limits/bitrix-limits.port', () => ({
  BitrixMethodPausedError: class extends Error {},
}))
vi.mock('@/shared/infra/log-error', () => ({ jobFailureLogFields: () => ({}) }))
vi.mock('@/shared/infra/logger', () => ({
  workerLogger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}))

import { jobLifecycleLogLevel } from './thinkzap-inbound.worker'

const run = (type: string, attemptsMade = 0) =>
  m.captured.fn!(
    {
      id: '1',
      attemptsMade,
      opts: { attempts: 3 },
      data: { source: 'bitrix', type, traceKey: 't', body: { x: 1 } },
    },
    'tok',
  )

describe('despacho do status da HubMessage no thinkzap-inbound', () => {
  beforeEach(() => vi.clearAllMocks())

  it('repassa traceKey e a tentativa de registro ao processor', async () => {
    await m.captured.fn!(
      {
        id: '1',
        attemptsMade: 0,
        opts: { attempts: 3 },
        data: {
          source: 'hubmessage-status',
          type: 'ErrorCallback',
          traceKey: 't',
          body: { _id: 'prov-1' },
          recordOnlyAttempt: 2,
        },
      },
      'tok',
    )

    expect(m.status).toHaveBeenCalledWith(
      { message: { _id: 'prov-1' } },
      expect.objectContaining({ traceKey: 't', recordOnlyAttempt: 2 }),
    )
  })

  it('despacha o status da Z-API com a tentativa do job', async () => {
    await m.captured.fn!(
      {
        id: '2',
        attemptsMade: 0,
        opts: { attempts: 3 },
        data: {
          source: 'z-api-status',
          type: 'MessageStatusCallback',
          traceKey: 't',
          body: { instanceId: 'Z-1', status: 'RECEIVED', ids: ['m-1'] },
          attempt: 1,
        },
      },
      'tok',
    )

    expect(m.zapiStatus).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'RECEIVED' }),
      expect.objectContaining({ traceKey: 't', attempt: 1 }),
    )
  })
})

describe('despacho de jobs da Z-API no thinkzap-inbound', () => {
  beforeEach(() => vi.clearAllMocks())

  const runZApi = (type: string) =>
    m.captured.fn!(
      {
        id: '3',
        attemptsMade: 0,
        opts: { attempts: 3 },
        data: { source: 'z-api', type, traceKey: 't', body: { x: 1 } },
      },
      'tok',
    )

  it('reação vai para o processor de reação, e não para o de mensagem recebida', async () => {
    await runZApi('reaction')

    expect(m.reaction).toHaveBeenCalledWith({ x: 1 }, expect.anything())
    expect(m.zapiReceived).not.toHaveBeenCalled()
    expect(m.sentByMe).not.toHaveBeenCalled()
  })

  it('mensagem recebida continua no processor de mensagem', async () => {
    await runZApi('received-message')

    expect(m.zapiReceived).toHaveBeenCalledTimes(1)
    expect(m.reaction).not.toHaveBeenCalled()
  })

  it('mensagem enviada pelo aparelho continua no espelhamento', async () => {
    await runZApi('sent-by-me')

    expect(m.sentByMe).toHaveBeenCalledTimes(1)
    expect(m.reaction).not.toHaveBeenCalled()
    expect(m.zapiReceived).not.toHaveBeenCalled()
  })
})

describe('despacho de jobs bitrix do thinkzap-inbound', () => {
  beforeEach(() => vi.clearAllMocks())

  it('edição vai para o processor de edição', async () => {
    await run('ONIMCONNECTORMESSAGEUPDATE')
    expect(m.update).toHaveBeenCalledWith({ x: 1 })
    expect(m.del).not.toHaveBeenCalled()
    expect(m.received).not.toHaveBeenCalled()
  })

  it('exclusão vai para o processor de exclusão', async () => {
    await run('ONIMCONNECTORMESSAGEDELETE')
    expect(m.del).toHaveBeenCalledWith({ x: 1 })
    expect(m.update).not.toHaveBeenCalled()
    expect(m.received).not.toHaveBeenCalled()
  })

  it('mensagem recebida segue no processor de mensagem recebida', async () => {
    await run('ONIMCONNECTORMESSAGEADD')
    expect(m.received).toHaveBeenCalledTimes(1)
    expect(m.update).not.toHaveBeenCalled()
    expect(m.del).not.toHaveBeenCalled()
  })

  it.each([
    [0, false],
    [1, false],
    [2, true],
  ])(
    'com %i tentativa(s) anterior(es) informa isLastAttempt=%s',
    async (attemptsMade, isLastAttempt) => {
      await run('ONIMCONNECTORMESSAGEADD', attemptsMade)
      expect(m.received).toHaveBeenCalledWith(
        { x: 1 },
        expect.objectContaining({ isLastAttempt }),
      )
    },
  )
})

describe('nível do log de ciclo de vida do job', () => {
  it.each([
    ['retentativa de registro de status', { recordOnlyAttempt: 1 }, 'debug'],
    ['status original', {}, 'info'],
  ] as const)('%s', (_, extra, level) => {
    expect(
      jobLifecycleLogLevel({
        source: 'hubmessage-status',
        type: 'MessageStatusCallback',
        traceKey: 't',
        body: {},
        ...extra,
      }),
    ).toBe(level)
  })

  it('status da Z-API fica sempre em debug', () => {
    expect(
      jobLifecycleLogLevel({
        source: 'z-api-status',
        type: 'MessageStatusCallback',
        traceKey: 't',
        body: {},
      }),
    ).toBe('debug')
  })

  it('outras origens seguem em info', () => {
    expect(
      jobLifecycleLogLevel({
        source: 'bitrix',
        type: 'ONIMCONNECTORMESSAGEADD',
        traceKey: 't',
        body: {},
      } as Parameters<typeof jobLifecycleLogLevel>[0]),
    ).toBe('info')
  })

  it('sem dados do job segue em info', () => {
    expect(jobLifecycleLogLevel(undefined)).toBe('info')
  })
})

describe('aviso de ligação', () => {
  it('concluído, o job não guarda o link da gravação', async () => {
    const updateData = vi.fn()
    await m.captured.fn!(
      {
        id: '3',
        attemptsMade: 0,
        opts: { attempts: 7 },
        updateData,
        data: {
          source: 'z-api',
          type: 'call-event',
          traceKey: 't',
          body: { callId: 'C', callRecordingUrl: 'https://x.test/a.mp3' },
        },
      },
      'tok',
    )

    expect(updateData).toHaveBeenCalledWith(
      expect.objectContaining({ body: { callId: 'C' } }),
    )
  })
})
