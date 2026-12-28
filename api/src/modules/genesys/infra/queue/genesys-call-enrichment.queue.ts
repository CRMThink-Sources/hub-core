import { Queue } from 'bullmq'
import { bullBaseOptions } from '@/queue/redis-connection'
import { apiLogger } from '@/shared/infra/logger'
import { getLogContext } from '@/shared/infra/log-context'
import type { EnrichCallActivityInput } from '../../application/enrich-call-activity'

export const GENESYS_CALL_ENRICHMENT = 'genesys-call-enrichment'

// O analytics leva dezenas de segundos para processar a conversa.
const FIRST_DELAY_MS = 30_000

// Exponencial a partir de 15s: ~30min no total, o bastante para um pós-atendimento longo.
export const ENRICHMENT_ATTEMPTS = 8

export type GenesysCallEnrichmentJob = EnrichCallActivityInput & {
  appId: string
  traceKey?: string
}

export const genesysCallEnrichmentQueue = new Queue<GenesysCallEnrichmentJob>(
  GENESYS_CALL_ENRICHMENT,
  bullBaseOptions,
)

export async function enqueueCallEnrichment(
  job: GenesysCallEnrichmentJob,
): Promise<void> {
  await genesysCallEnrichmentQueue.add(
    'enrich-call',
    { ...job, traceKey: job.traceKey ?? getLogContext().traceKey },
    {
      // Por atividade: a mesma ligação registrada em dois cards enriquece os dois.
      jobId: `genesys-call-${job.call.conversationId}-${job.activityId}`,
      delay: FIRST_DELAY_MS,
      attempts: ENRICHMENT_ATTEMPTS,
      backoff: { type: 'exponential', delay: 15_000 },
      removeOnComplete: true,
      removeOnFail: { age: 7 * 24 * 60 * 60 },
    },
  )

  apiLogger.info(
    {
      app: 'genesys',
      queue: GENESYS_CALL_ENRICHMENT,
      appId: job.appId,
      conversationId: job.call.conversationId,
    },
    'Genesys call enrichment job enqueued',
  )
}
