import {
  recordZApiDeliveryProgress,
  ZAPI_PROGRESS_RETRY_DELAYS_MS,
  type ZApiProgressResult,
} from '@/modules/thinkzap/application/record-zapi-delivery-progress'
import type { AppendJobLog } from '@/modules/thinkzap/domain/ports/job-log.port'
import { noopJobLog } from '@/modules/thinkzap/domain/ports/job-log.port'
import { PrismaInstanceRepository } from '@/modules/thinkzap/infra/persistence/repositories/prisma-instance.repository'
import { PrismaWidgetOutboxRepository } from '@/modules/thinkzap/infra/persistence/repositories/prisma-widget-outbox.repository'
import { makePublishSendState } from '@/modules/thinkzap/main/make-send-notice-deps'
import {
  enqueueThinkzapInboundJob,
  zApiStatusJobId,
} from '@/queue/thinkzap-inbound.queue'
import { createWorkerSourceLogger } from '@/shared/infra/logger'
import type { StatusCallbackEvent } from '@/shared/infra/handlers/z-api/z-api'

const log = createWorkerSourceLogger('z-api')

/**
 * Entrega e leitura de uma mensagem enviada pela Z-API: grava na row do outbox e
 * atualiza o aviso do envio no CRM.
 *
 * Se a row ainda não existe, volta para a fila com espera: o status chega ~1s depois
 * do aceite e pode vencer a gravação do id do provider pelo worker de envio. Esgotadas
 * as tentativas, o evento é de mensagem que nunca passou pelo outbox e é descartado.
 *
 * O `instanceId` do callback é o id da instância **na Z-API**; a coluna do outbox guarda
 * o UUID interno (`Instance.id`). Buscar a row com o id da Z-API nunca acha nada e
 * descarta todo status em silêncio: por isso a instância é resolvida antes. Instância
 * desconhecida é descartada sem retentativa — esperar não a faria aparecer.
 */
export async function processZApiDeliveryStatus(
  event: StatusCallbackEvent,
  deps: {
    appendJobLog: AppendJobLog
    traceKey: string
    attempt?: number
  } = { appendJobLog: noopJobLog, traceKey: '' },
): Promise<ZApiProgressResult[]> {
  const attempt = deps.attempt ?? 0
  const outbox = new PrismaWidgetOutboxRepository()
  const publish = makePublishSendState()
  const results: ZApiProgressResult[] = []

  const instance = await new PrismaInstanceRepository().getInstanceByInstanceId(
    event.instanceId,
  )
  if (!instance) {
    log.debug(
      {
        app: 'thinkzap',
        source: 'z-api',
        instanceId: event.instanceId,
        status: event.status,
        traceKey: deps.traceKey,
      },
      'Status da Z-API de instância desconhecida: descartado',
    )
    return results
  }

  for (const providerMessageId of event.ids ?? []) {
    const result = await recordZApiDeliveryProgress(
      {
        instanceId: instance.id,
        providerMessageId,
        status: event.status,
        moment: event.momment ?? event.moment,
      },
      { outbox, publish, now: () => new Date() },
    )
    results.push(result)

    await deps.appendJobLog(
      `Status Z-API | status=${event.status} | tentativa=${attempt} | ` +
        `resultado=${result}`,
    )

    // Só o que foi gravado sobe de nível: quase todo status é de mensagem fora do
    // outbox e inundaria o log.
    const gravado = result === 'recorded' || result === 'recorded-campaign'
    log[gravado ? 'info' : 'debug'](
      {
        app: 'thinkzap',
        source: 'z-api',
        instanceId: event.instanceId,
        providerMessageId,
        status: event.status,
        attempt,
        result,
        traceKey: deps.traceKey,
      },
      'Status da Z-API processado',
    )

    const delay = ZAPI_PROGRESS_RETRY_DELAYS_MS[attempt]
    if (result !== 'row-missing' || delay === undefined) continue

    await enqueueThinkzapInboundJob(
      {
        source: 'z-api-status',
        type: 'MessageStatusCallback',
        body: { ...event, ids: [providerMessageId] },
        traceKey: deps.traceKey,
        attempt: attempt + 1,
      },
      {
        jobId: zApiStatusJobId(event.status, providerMessageId, attempt + 1),
        delay,
      },
    )
  }

  return results
}
