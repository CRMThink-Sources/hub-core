import { Queue } from 'bullmq'
import { bullBaseOptions, redisConnection } from '@/queue/redis-connection'
import { getLogContext } from '@/shared/infra/log-context'

export const GENESYS_IDENTITY_REINDEX = 'genesys-identity-reindex'

export type GenesysIdentityReindexJob = {
  appId: string
  traceKey?: string
}

export type ReindexState = 'idle' | 'queued' | 'running'

export const genesysIdentityReindexQueue = new Queue<GenesysIdentityReindexJob>(
  GENESYS_IDENTITY_REINDEX,
  bullBaseOptions,
)

/**
 * Duas vagas por app. Pedido com varredura rodando entra na outra vaga e roda
 * depois dela, já com as fontes novas; um terceiro pedido cai na vaga que já
 * espera, que também vai ler as fontes atuais quando começar.
 */
const slotsOf = (appId: string) =>
  [`genesys-reindex-${appId}-a`, `genesys-reindex-${appId}-b`] as const

const PENDING_STATES = new Set(['waiting', 'delayed', 'prioritized'])

async function stateOf(jobId: string): Promise<string | null> {
  const job = await genesysIdentityReindexQueue.getJob(jobId)
  return job ? await job.getState() : null
}

export async function enqueueIdentityReindex(
  job: GenesysIdentityReindexJob,
): Promise<void> {
  const slots = slotsOf(job.appId)
  const states = await Promise.all(slots.map(stateOf))

  if (states.some(state => state !== null && PENDING_STATES.has(state))) return

  // As duas ativas por um instante (a segunda indo para a espera): `add` com
  // id de job ativo seria ignorado. Fica marcado e o job que terminar reenfileira.
  if (states.every(state => state === 'active')) {
    await redisConnection.set(dirtyKey(job.appId), '1', 'EX', DIRTY_TTL_S)
    return
  }

  const activeIndex = states.indexOf('active')
  const jobId = activeIndex === -1 ? slots[0] : slots[1 - activeIndex]

  // Mesmo jobId em pedidos simultâneos: o BullMQ ignora o segundo.
  await genesysIdentityReindexQueue.add(
    'reindex',
    { ...job, traceKey: job.traceKey ?? getLogContext().traceKey },
    {
      jobId,
      attempts: 2,
      backoff: { type: 'fixed', delay: 60_000 },
      removeOnComplete: true,
      removeOnFail: true,
    },
  )
}

const DIRTY_TTL_S = 3600
const dirtyKey = (appId: string) => `genesys:reindex-dirty:${appId}`

/** Pedido que chegou com as duas vagas ativas; consome a marca. */
export async function takeReindexRequestedWhileBusy(
  appId: string,
): Promise<boolean> {
  return (await redisConnection.del(dirtyKey(appId))) > 0
}

export async function getIdentityReindexState(
  appId: string,
): Promise<ReindexState> {
  const states = await Promise.all(slotsOf(appId).map(stateOf))

  if (states.includes('active')) return 'running'
  if (states.some(state => state !== null && PENDING_STATES.has(state))) {
    return 'queued'
  }
  return 'idle'
}
