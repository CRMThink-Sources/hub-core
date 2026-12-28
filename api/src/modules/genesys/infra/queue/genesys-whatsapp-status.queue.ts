import { Queue } from 'bullmq'
import { bullBaseOptions } from '@/queue/redis-connection'
import { getLogContext } from '@/shared/infra/log-context'

export const GENESYS_WHATSAPP_STATUS = 'genesys-whatsapp-status'

// O status sai de `queued` em poucos segundos.
const FIRST_DELAY_MS = 5_000

// Exponencial a partir de 10s: ~2h no total, para pegar o "lido" de quem demora a abrir.
export const WHATSAPP_STATUS_ATTEMPTS = 10

export type GenesysWhatsappStatusJob = {
  appId: string
  dispatchId: string
  /** Resposta do envio; o job grava se o registro ficou sem ela. */
  sent?: { id: string; conversationId: string }
  traceKey?: string
}

export const genesysWhatsappStatusQueue = new Queue<GenesysWhatsappStatusJob>(
  GENESYS_WHATSAPP_STATUS,
  bullBaseOptions,
)

export async function enqueueWhatsappStatus(
  job: GenesysWhatsappStatusJob,
): Promise<void> {
  await genesysWhatsappStatusQueue.add(
    'track-whatsapp',
    { ...job, traceKey: job.traceKey ?? getLogContext().traceKey },
    {
      jobId: `genesys-wa-${job.dispatchId}`,
      delay: FIRST_DELAY_MS,
      attempts: WHATSAPP_STATUS_ATTEMPTS,
      backoff: { type: 'exponential', delay: 10_000 },
      removeOnComplete: true,
      removeOnFail: { age: 7 * 24 * 60 * 60 },
    },
  )
}
