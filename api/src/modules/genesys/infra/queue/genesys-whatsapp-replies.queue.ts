import { Queue } from 'bullmq'
import { bullBaseOptions } from '@/queue/redis-connection'
import { getLogContext } from '@/shared/infra/log-context'

export const GENESYS_WHATSAPP_REPLIES = 'genesys-whatsapp-replies'

const FAST_DELAY_MS = 5 * 60_000
const SLOW_DELAY_MS = 30 * 60_000
const FAST_WINDOW_MS = 60 * 60_000

export type GenesysWhatsappRepliesJob = {
  appId: string
  dispatchId: string
  traceKey?: string
}

export const genesysWhatsappRepliesQueue = new Queue<GenesysWhatsappRepliesJob>(
  GENESYS_WHATSAPP_REPLIES,
  bullBaseOptions,
)

/** Quem responde costuma responder logo; depois disso, consulta espaçada. */
export function nextRepliesDelay(ageMs: number): number {
  return ageMs < FAST_WINDOW_MS ? FAST_DELAY_MS : SLOW_DELAY_MS
}

/** Mesmo `jobId` por disparo: chamar de novo enquanto acompanha não duplica. */
export async function enqueueWhatsappReplies(
  job: GenesysWhatsappRepliesJob,
): Promise<void> {
  await genesysWhatsappRepliesQueue.add(
    'track-replies',
    { ...job, traceKey: job.traceKey ?? getLogContext().traceKey },
    {
      jobId: `genesys-wa-replies-${job.dispatchId}`,
      delay: FAST_DELAY_MS,
      attempts: 3,
      backoff: { type: 'exponential', delay: 60_000 },
      removeOnComplete: true,
      removeOnFail: { age: 7 * 24 * 60 * 60 },
    },
  )
}
