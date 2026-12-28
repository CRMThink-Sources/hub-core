import { DelayedError, Worker } from 'bullmq'
import { bullBaseOptions } from '@/queue/redis-connection'
import {
  THINKZAP_INBOUND,
  ThinkzapInboundJob,
} from '@/queue/thinkzap-inbound.queue'
import { processZApiReceivedMessage } from './z-api-received-message.processor'
import { processZApiSentByMeMessage } from './z-api-sent-by-me.processor'
import { processZApiReaction } from './z-api-reaction.processor'
import { processZApiCallEvent } from './z-api-call-event.processor'
import {
  ZAPI_REACTION_JOB_TYPE,
  ZAPI_CALL_EVENT_JOB_TYPE,
  ZAPI_SENT_BY_ME_JOB_TYPE,
} from '@/shared/infra/handlers/z-api/received-message.handler'
import { processHubMessageReceivedMessage } from './hubmessage-received-message.processor'
import type {
  HubMessageStatusEnvelope,
  HubMessageWebhookMessage,
} from '@/modules/thinkzap/domain/interfaces/hubmessage-events.interface'
import { processHubMessageDeliveryStatus } from './hubmessage-status.processor'
import { processZApiDeliveryStatus } from './z-api-status.processor'
import { processBitrixReceivedMessage } from './bitrix-received-message.processor'
import { processBitrixMessageUpdate } from './bitrix-message-update.processor'
import { processBitrixMessageDelete } from './bitrix-message-delete.processor'
import { processBitrixBotEvent } from './bitrix-bot-event.processor'
import {
  ReceivedMessageEvent,
  StatusCallbackEvent,
} from '@/shared/infra/handlers/z-api/z-api'
import {
  IBX24MessageEvent,
  IBX24MessageUpdateEvent,
  IBX24MessageDeleteEvent,
} from '@/modules/thinkzap/domain/interfaces/bitrix-events.interface'
import { workerLogger } from '@/shared/infra/logger'
import { AppendJobLog } from '@/modules/thinkzap/domain/ports/job-log.port'
import { makeAppendJobLog } from './append-job-log'
import { installBitrixLimits } from '@/shared/infra/bitrix-limits/install-bitrix-limits'
import { BitrixMethodPausedError } from '@/shared/infra/bitrix-limits/bitrix-limits.port'
// Efeito colateral: registram esses Workers neste mesmo processo.
import './thinkzap-connection-events.worker'
import './thinkzap-line-connected-sync.worker'
import { jobFailureLogFields } from '@/shared/infra/log-error'
import { PrismaDeliveryAttemptRepository } from '@/modules/thinkzap/infra/persistence/repositories/prisma-delivery-attempt.repository'
import { PrismaInboundFailureRepository } from '@/modules/thinkzap/infra/persistence/repositories/prisma-inbound-failure.repository'
import { PrismaInstanceRepository } from '@/modules/thinkzap/infra/persistence/repositories/prisma-instance.repository'
import { PrismaDomainRepository } from '@/shared/infra/persistence/repositories/prisma-domain.repository'
import {
  captureInboundFailure,
  withoutRecordingUrl,
} from './capture-inbound-failure'
import { makeResolveInboundOwner } from './resolve-inbound-owner'

// O limite do Bitrix conta por instalação, não por processo: compartilha o balde com a API.
installBitrixLimits()

// Widget outbound roda em processo próprio para envio lento não segurar slot do inbound.
async function processJob(
  data: ThinkzapInboundJob,
  appendJobLog: AppendJobLog,
  isLastAttempt: boolean,
) {
  // `type` pode faltar (HubMessage nem sempre manda); `traceKey` liga esta aba ao Loki.
  await appendJobLog(
    `Job recebido | source=${data.source} | type=${data.type || '—'} | ` +
      `traceKey=${data.traceKey || '—'}`,
  )

  if (data.source === 'z-api' && data.type === ZAPI_SENT_BY_ME_JOB_TYPE) {
    // Mesmo corpo do `ReceivedCallback`, mas enviado pelo aparelho da linha: espelha.
    workerLogger.debug(
      { app: 'thinkzap', source: data.source, type: data.type },
      'Processing inbound job',
    )
    await processZApiSentByMeMessage(data.body as ReceivedMessageEvent, {
      appendJobLog,
    })
  } else if (data.source === 'z-api' && data.type === ZAPI_REACTION_JOB_TYPE) {
    // Antes do ramo genérico `z-api`: sem este desvio a reação cairia no fluxo de mensagem
    // recebida e viraria uma mensagem vazia no canal aberto.
    workerLogger.debug(
      { app: 'thinkzap', source: data.source, type: data.type },
      'Processing inbound job',
    )
    await processZApiReaction(data.body as ReceivedMessageEvent, {
      appendJobLog,
    })
  } else if (
    data.source === 'z-api' &&
    data.type === ZAPI_CALL_EVENT_JOB_TYPE
  ) {
    await processZApiCallEvent(data.body as ReceivedMessageEvent, {
      appendJobLog,
    })
  } else if (data.source === 'z-api') {
    workerLogger.debug(
      { app: 'thinkzap', source: data.source, type: data.type },
      'Processing inbound job',
    )
    await processZApiReceivedMessage(data.body as ReceivedMessageEvent, {
      appendJobLog,
    })
  } else if (data.source === 'z-api-status') {
    // Entrega/leitura de mensagem nossa pela Z-API: corpo com `ids` e `status`.
    workerLogger.debug(
      { app: 'thinkzap', source: data.source, type: data.type },
      'Processing inbound job',
    )
    await processZApiDeliveryStatus(
      data.body as unknown as StatusCallbackEvent,
      {
        appendJobLog,
        traceKey: data.traceKey,
        attempt: data.attempt,
      },
    )
  } else if (data.source === 'hubmessage') {
    workerLogger.debug(
      { app: 'thinkzap', source: data.source, type: data.type },
      'Processing inbound job',
    )
    await processHubMessageReceivedMessage(
      data.body as unknown as HubMessageWebhookMessage,
      { appendJobLog },
    )
  } else if (data.source === 'hubmessage-status') {
    // Status de mensagem nossa: corpo sem `sender`, com `contents[].state`.
    workerLogger.debug(
      { app: 'thinkzap', source: data.source, type: data.type },
      'Processing inbound job',
    )
    await processHubMessageDeliveryStatus(
      { message: data.body } as unknown as HubMessageStatusEnvelope,
      {
        appendJobLog,
        traceKey: data.traceKey,
        recordOnlyAttempt: data.recordOnlyAttempt,
      },
    )
  } else if (data.source === 'bitrix-bot') {
    // Antes do branch `'bitrix'`: o processor lê `bot`/`chat`/`user`, não `data.MESSAGES`.
    workerLogger.debug(
      { app: 'thinkzap', source: data.source, type: data.type },
      'Processing inbound job',
    )
    await processBitrixBotEvent(data.body, { appendJobLog })
  } else if (data.source === 'bitrix') {
    workerLogger.debug(
      { app: 'thinkzap', source: data.source, type: data.type },
      'Processing inbound job',
    )
    if (data.type === 'ONIMCONNECTORMESSAGEUPDATE') {
      await processBitrixMessageUpdate(
        data.body as unknown as IBX24MessageUpdateEvent,
      )
    } else if (data.type === 'ONIMCONNECTORMESSAGEDELETE') {
      await processBitrixMessageDelete(
        data.body as unknown as IBX24MessageDeleteEvent,
      )
    } else {
      await processBitrixReceivedMessage(
        data.body as unknown as IBX24MessageEvent,
        {
          appendJobLog,
          isLastAttempt,
        },
      )
    }
  }
}

/**
 * Início da tentativa em curso, por job, para a duração gravada no log de tentativas.
 * `WeakMap` para o job liberado pelo BullMQ não ficar preso aqui.
 */
const attemptStartedAt = new WeakMap<object, number>()

const failureCapture = {
  attempts: new PrismaDeliveryAttemptRepository(),
  failures: new PrismaInboundFailureRepository(),
  resolveOwner: makeResolveInboundOwner({
    getDomainByName: name => new PrismaDomainRepository().getDomain(name),
    getDomainById: id => new PrismaDomainRepository().getDomainById(id),
    getInstanceByZApiInstanceId: id =>
      new PrismaInstanceRepository().getInstanceByInstanceId(id),
    getInstanceByChannelId: id =>
      new PrismaInstanceRepository().getInstanceByChannelId(id),
  }),
  logger: workerLogger,
}

/** Job concluído fica 24 h no Redis; o link da gravação não precisa ficar. */
async function forgetRecordingUrl(job: {
  data: unknown
  updateData(data: unknown): Promise<unknown>
}) {
  const data = job.data as ThinkzapInboundJob
  if (data.type !== ZAPI_CALL_EVENT_JOB_TYPE) return
  await job.updateData({ ...data, body: withoutRecordingUrl(data.body) })
}

export const thinkzapInboundWorker = new Worker(
  THINKZAP_INBOUND,
  async (job, token) => {
    attemptStartedAt.set(job, Date.now())
    try {
      // `attemptsMade` conta só as tentativas anteriores.
      await processJob(
        job.data as ThinkzapInboundJob,
        makeAppendJobLog(job),
        job.attemptsMade + 1 >= (job.opts.attempts ?? 1),
      )
      await forgetRecordingUrl(job)
    } catch (err) {
      // Pausa por `OPERATION_TIME_LIMIT` dura mais que o backoff: reagenda sem gastar tentativa.
      if (err instanceof BitrixMethodPausedError) {
        workerLogger.warn(
          {
            app: 'thinkzap',
            queue: THINKZAP_INBOUND,
            jobId: job.id,
            method: err.method,
            domain: err.domain,
            retryAt: new Date(err.untilMs).toISOString(),
            bitrixMethodPaused: true,
          },
          'Metodo do Bitrix pausado — reagendando o job sem gastar tentativa',
        )

        await job.moveToDelayed(err.untilMs, token)
        // Exigido pelo BullMQ para não tratar o job como concluído.
        throw new DelayedError()
      }

      throw err
    }
  },
  {
    ...bullBaseOptions,
    concurrency: 10,
  },
)

thinkzapInboundWorker.on('failed', (job, err) => {
  const data = job?.data as ThinkzapInboundJob | undefined
  workerLogger.error(
    {
      event: 'worker.job.failed',
      app: 'thinkzap',
      queue: THINKZAP_INBOUND,
      jobId: job?.id,
      source: data?.source,
      type: data?.type,
      attemptsMade: job?.attemptsMade,
      ...jobFailureLogFields(err),
    },
    'Worker job failed',
  )

  // Registro das tentativas e da falha final (`admin-falhas-recebimento`). Não lança.
  const startedAt = job ? attemptStartedAt.get(job) : undefined
  void captureInboundFailure(
    job as Parameters<typeof captureInboundFailure>[0],
    err,
    startedAt === undefined ? undefined : Date.now() - startedAt,
    failureCapture,
  )
})

/**
 * A retentativa só de registro do status da HubMessage volta para todo envio fora do
 * outbox (resposta do operador, bot), o caso comum de Entregue e Lido: em info, cada
 * mensagem enviada somaria linhas de active/completed sem nada a dizer.
 *
 * O status da Z-API (`z-api-status`) fica sempre em debug, retentativa ou não: é um por
 * mensagem enviada e por estado, e o que foi gravado o próprio processor loga em info.
 */
export function jobLifecycleLogLevel(
  data: ThinkzapInboundJob | undefined,
): 'info' | 'debug' {
  if (data?.source === 'z-api-status') return 'debug'
  return data?.source === 'hubmessage-status' &&
    data.recordOnlyAttempt !== undefined
    ? 'debug'
    : 'info'
}

thinkzapInboundWorker.on('completed', job => {
  const data = job?.data as ThinkzapInboundJob | undefined
  workerLogger[jobLifecycleLogLevel(data)](
    {
      event: 'worker.job.completed',
      app: 'thinkzap',
      queue: THINKZAP_INBOUND,
      jobId: job?.id,
      source: data?.source,
      type: data?.type,
      attemptsMade: job?.attemptsMade,
    },
    'Worker job completed',
  )
})

thinkzapInboundWorker.on('active', job => {
  const data = job?.data as ThinkzapInboundJob | undefined
  workerLogger[jobLifecycleLogLevel(data)](
    {
      event: 'worker.job.active',
      app: 'thinkzap',
      queue: THINKZAP_INBOUND,
      jobId: job?.id,
      source: data?.source,
      type: data?.type,
      attemptsMade: job?.attemptsMade,
    },
    'Worker job active',
  )
})

thinkzapInboundWorker.on('ready', () => {
  workerLogger.info(
    { event: 'worker.ready', app: 'thinkzap', queue: THINKZAP_INBOUND },
    'Thinkzap inbound worker is ready',
  )
})
