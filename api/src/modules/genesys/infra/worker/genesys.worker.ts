import { randomUUID } from 'node:crypto'
import { DelayedError, Worker, type Job } from 'bullmq'
import { bullBaseOptions } from '@/queue/redis-connection'
import { createWorkerLogger } from '@/shared/infra/logger'
import { installBitrixLimits } from '@/shared/infra/bitrix-limits/install-bitrix-limits'
import type { BitrixClient } from '@/shared/infra/clients/bitrix.client'
import { makeBitrixClientByAppId } from '@/shared/main/make-bitrix-client'
import { runWithLogContext } from '@/shared/infra/log-context'
import { setTenantLogContext } from '@/shared/infra/log-tenant'
import { AppError } from '@/shared/domain/errors/app-error'
import {
  appErrorLogFields,
  jobFailureLogFields,
} from '@/shared/infra/log-error'
import { enrichCallActivity } from '../../application/enrich-call-activity'
import { logGenesysError } from '../../errors/catalog'
import {
  identityIndexRepository,
  identitySourceRepository,
  orgConfigRepository,
  whatsappDispatchRepository,
} from '../../main/make-genesys-deps'
import { indexIdentities } from '../../application/index-identities'
import { withReindexLock } from '../locks/reindex-lock'
import { withWhatsappCardLock } from '../locks/call-activity-lock'
import { trackWhatsappStatus } from '../../application/track-whatsapp-status'
import {
  REPLIES_MAX_AGE_MS,
  trackWhatsappReplies,
} from '../../application/track-whatsapp-replies'
import {
  classifyDeliveryFailure,
  isFailedStatus,
} from '../../domain/whatsapp-template'
import { GenesysClient } from '../clients/genesys.client'
import {
  ENRICHMENT_ATTEMPTS,
  GENESYS_CALL_ENRICHMENT,
  type GenesysCallEnrichmentJob,
} from '../queue/genesys-call-enrichment.queue'
import {
  GENESYS_WHATSAPP_STATUS,
  WHATSAPP_STATUS_ATTEMPTS,
  type GenesysWhatsappStatusJob,
} from '../queue/genesys-whatsapp-status.queue'
import {
  enqueueWhatsappReplies,
  GENESYS_WHATSAPP_REPLIES,
  nextRepliesDelay,
  type GenesysWhatsappRepliesJob,
} from '../queue/genesys-whatsapp-replies.queue'
import {
  enqueueIdentityReindex,
  GENESYS_IDENTITY_REINDEX,
  takeReindexRequestedWhileBusy,
  type GenesysIdentityReindexJob,
} from '../queue/genesys-identity-reindex.queue'

// `shared`: as rotas da Genesys já logam assim; `LogApp` ainda não tem `genesys`.
const log = createWorkerLogger('shared')

/** Detalhe ainda não pronto. Retentativa esperada — não é falha. */
class CallNotReadyError extends Error {
  constructor() {
    super('Detalhes da ligação ainda não disponíveis no Genesys')
  }
}

// O balde de requests do Bitrix é por portal: sem isso o worker gasta a cota dos outros.
installBitrixLimits()

async function processJob(job: Job<GenesysCallEnrichmentJob>): Promise<void> {
  const { appId, activityId, call } = job.data
  await setTenantLogContext(appId)

  const config = await orgConfigRepository.findByAppId(appId)
  if (!config?.clientId || !config.clientSecret) {
    // Instalação só com softphone: o card básico é o registro final.
    log.info(
      { event: 'worker.job.skipped', conversationId: call.conversationId },
      'Sem credencial da Genesys — enriquecimento pulado',
    )
    return
  }

  const genesys = new GenesysClient({
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    region: config.region,
  })
  const bitrix = (await makeBitrixClientByAppId(appId)) as BitrixClient
  const lastAttempt = job.attemptsMade + 1 >= ENRICHMENT_ATTEMPTS

  const outcome = await enrichCallActivity(
    { bitrix, genesys },
    { activityId, call },
    { force: lastAttempt },
  )

  if (outcome === 'not_ready') throw new CallNotReadyError()

  if (outcome === 'unavailable') {
    logGenesysError(
      log,
      'genesys.call.enrichment_unavailable',
      { event: 'worker.job.gave_up', conversationId: call.conversationId },
      {
        msg: 'Genesys não devolveu a conversa — card mantido com dados básicos',
      },
    )
    return
  }

  log.info(
    {
      event: 'worker.job.completed',
      conversationId: call.conversationId,
      activityId,
      attempt: job.attemptsMade + 1,
    },
    'Card da ligação enriquecido com dados da Genesys',
  )
}

const worker = new Worker<GenesysCallEnrichmentJob>(
  GENESYS_CALL_ENRICHMENT,
  job =>
    runWithLogContext({ traceKey: job.data.traceKey ?? randomUUID() }, () =>
      processJob(job),
    ),
  { ...bullBaseOptions, concurrency: 5 },
)

worker.on('failed', (job, err) => {
  const base = {
    event: 'worker.job.failed',
    queue: GENESYS_CALL_ENRICHMENT,
    jobId: job?.id,
    appId: job?.data?.appId,
    conversationId: job?.data?.call?.conversationId,
    attemptsMade: job?.attemptsMade,
  }

  if (err instanceof CallNotReadyError) {
    log.info(
      base,
      'Detalhes da ligação ainda não prontos — nova tentativa agendada',
    )
    return
  }
  if (err instanceof AppError) {
    log.error(appErrorLogFields(err, base), 'Enriquecimento da ligação falhou')
    return
  }
  log.error(
    { ...base, ...jobFailureLogFields(err) },
    'Enriquecimento da ligação falhou',
  )
})

/** Status ainda pode mudar. Retentativa esperada — não é falha. */
class StatusNotFinalError extends Error {
  constructor() {
    super('Mensagem de WhatsApp ainda sem status final')
  }
}

async function processWhatsappJob(
  job: Job<GenesysWhatsappStatusJob>,
): Promise<void> {
  const { appId, dispatchId, sent } = job.data
  await setTenantLogContext(appId)

  // Lido dentro da trava: o job das respostas pode ter gravado no meio.
  const outcome = await withWhatsappCardLock(dispatchId, async () => {
    let dispatch = await whatsappDispatchRepository.findById(dispatchId)
    // O envio saiu mas o banco falhou ao gravar: sem isto não há status nem atividade.
    if (dispatch && !dispatch.messageId && sent) {
      dispatch = await whatsappDispatchRepository.update(dispatch.id, {
        messageId: sent.id,
        conversationId: sent.conversationId,
        status: 'queued',
      })
    }
    const config = await orgConfigRepository.findByAppId(appId)
    if (!dispatch || !config?.clientId || !config.clientSecret) return null

    const genesys = new GenesysClient({
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      region: config.region,
    })
    const bitrix = (await makeBitrixClientByAppId(appId)) as BitrixClient

    return trackWhatsappStatus(
      { genesys, bitrix, dispatches: whatsappDispatchRepository },
      dispatch,
    )
  })
  if (!outcome) return

  const lastAttempt = job.attemptsMade + 1 >= WHATSAPP_STATUS_ATTEMPTS
  const { status, errorMessage, messageId, conversationId } = outcome.dispatch

  if (conversationId && !isFailedStatus(status)) {
    await enqueueWhatsappReplies({ appId, dispatchId })
  }

  // Pendência de atributo/atividade segura o job mesmo com status final.
  const done = (outcome.final && !outcome.pendingSideEffects) || lastAttempt
  if (!done) throw new StatusNotFinalError()

  if (isFailedStatus(status)) {
    logGenesysError(
      log,
      classifyDeliveryFailure(errorMessage),
      { event: 'worker.job.completed', dispatchId, messageId, status },
      { msg: errorMessage ?? 'WhatsApp não entregou a mensagem' },
    )
    return
  }

  log.info(
    { event: 'worker.job.completed', dispatchId, messageId, status },
    'Acompanhamento do WhatsApp encerrado',
  )
}

const whatsappWorker = new Worker<GenesysWhatsappStatusJob>(
  GENESYS_WHATSAPP_STATUS,
  job =>
    runWithLogContext({ traceKey: job.data.traceKey ?? randomUUID() }, () =>
      processWhatsappJob(job),
    ),
  { ...bullBaseOptions, concurrency: 5 },
)

whatsappWorker.on('failed', (job, err) => {
  const base = {
    event: 'worker.job.failed',
    queue: GENESYS_WHATSAPP_STATUS,
    jobId: job?.id,
    appId: job?.data?.appId,
    dispatchId: job?.data?.dispatchId,
    attemptsMade: job?.attemptsMade,
  }

  if (err instanceof StatusNotFinalError) {
    log.info(base, 'WhatsApp ainda sem status final — nova consulta agendada')
    return
  }
  if (err instanceof AppError) {
    log.error(appErrorLogFields(err, base), 'Acompanhamento do WhatsApp falhou')
    return
  }
  log.error(
    { ...base, ...jobFailureLogFields(err) },
    'Acompanhamento do WhatsApp falhou',
  )
})

async function processRepliesJob(
  job: Job<GenesysWhatsappRepliesJob>,
  token?: string,
): Promise<void> {
  const { appId, dispatchId } = job.data
  await setTenantLogContext(appId)

  // Falha passageira não pode encerrar dias de acompanhamento: loga e segue a agenda.
  const result = await withWhatsappCardLock(dispatchId, () =>
    checkReplies(appId, dispatchId),
  ).catch((err: unknown) => {
    const base = {
      event: 'worker.job.retry',
      queue: GENESYS_WHATSAPP_REPLIES,
      dispatchId,
    }
    log.warn(
      err instanceof AppError
        ? appErrorLogFields(err, base)
        : { ...base, ...jobFailureLogFields(err) },
      'Consulta das respostas do WhatsApp falhou — nova consulta agendada',
    )
    return { done: false, replies: null }
  })

  // Sem o disparo em mãos, a idade sai do job, criado logo depois do envio.
  const ageMs = Date.now() - job.timestamp

  if (result.done || ageMs >= REPLIES_MAX_AGE_MS) {
    log.info(
      {
        event: 'worker.job.completed',
        queue: GENESYS_WHATSAPP_REPLIES,
        dispatchId,
        replies: result.replies,
      },
      'Acompanhamento das respostas do WhatsApp encerrado',
    )
    return
  }

  await job.moveToDelayed(Date.now() + nextRepliesDelay(ageMs), token)
  throw new DelayedError()
}

async function checkReplies(
  appId: string,
  dispatchId: string,
): Promise<{ done: boolean; replies: number | null }> {
  const dispatch = await whatsappDispatchRepository.findById(dispatchId)
  const config = await orgConfigRepository.findByAppId(appId)
  if (!dispatch || !config?.clientId || !config.clientSecret) {
    return { done: true, replies: null }
  }

  const genesys = new GenesysClient({
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    region: config.region,
  })
  const bitrix = (await makeBitrixClientByAppId(appId)) as BitrixClient

  const outcome = await trackWhatsappReplies(
    { genesys, bitrix, dispatches: whatsappDispatchRepository },
    dispatch,
  )
  return { done: outcome.done, replies: outcome.dispatch.replies.length }
}

const repliesWorker = new Worker<GenesysWhatsappRepliesJob>(
  GENESYS_WHATSAPP_REPLIES,
  (job, token) =>
    runWithLogContext({ traceKey: job.data.traceKey ?? randomUUID() }, () =>
      processRepliesJob(job, token),
    ),
  { ...bullBaseOptions, concurrency: 5 },
)

repliesWorker.on('failed', (job, err) => {
  const base = {
    event: 'worker.job.failed',
    queue: GENESYS_WHATSAPP_REPLIES,
    jobId: job?.id,
    appId: job?.data?.appId,
    dispatchId: job?.data?.dispatchId,
    attemptsMade: job?.attemptsMade,
  }

  if (err instanceof AppError) {
    log.error(
      appErrorLogFields(err, base),
      'Acompanhamento das respostas falhou',
    )
    return
  }
  log.error(
    { ...base, ...jobFailureLogFields(err) },
    'Acompanhamento das respostas falhou',
  )
})

/** Outra varredura do mesmo portal ainda roda: volta para a fila e tenta depois. */
const REINDEX_BUSY_DELAY_MS = 30_000

async function processReindexJob(
  job: Job<GenesysIdentityReindexJob>,
  token?: string,
): Promise<void> {
  const { appId } = job.data
  await setTenantLogContext(appId)

  const startedAt = Date.now()
  const locked = await withReindexLock(appId, async () => {
    // Lidas já com a trava: um pedido que esperou a vez varre as fontes atuais.
    const sources = await identitySourceRepository.listByAppId(appId)
    const bitrix = (await makeBitrixClientByAppId(appId)) as BitrixClient
    const result = await indexIdentities(
      { client: bitrix, index: identityIndexRepository },
      appId,
      sources,
    )
    return { sources, result }
  })

  if (!locked) {
    await job.moveToDelayed(Date.now() + REINDEX_BUSY_DELAY_MS, token)
    throw new DelayedError()
  }

  const { sources, result } = locked.value

  log.info(
    {
      event: 'worker.job.completed',
      queue: GENESYS_IDENTITY_REINDEX,
      sources: sources.length,
      durationMs: Date.now() - startedAt,
      ...result,
    },
    'Índice de documentos atualizado',
  )

  if (await takeReindexRequestedWhileBusy(appId)) {
    await enqueueIdentityReindex({ appId })
  }
}

// Concorrência baixa: cada varredura já consome a cota inteira do portal.
const reindexWorker = new Worker<GenesysIdentityReindexJob>(
  GENESYS_IDENTITY_REINDEX,
  (job, token) =>
    runWithLogContext({ traceKey: job.data.traceKey ?? randomUUID() }, () =>
      processReindexJob(job, token),
    ),
  { ...bullBaseOptions, concurrency: 2 },
)

reindexWorker.on('failed', (job, err) => {
  const base = {
    event: 'worker.job.failed',
    queue: GENESYS_IDENTITY_REINDEX,
    jobId: job?.id,
    appId: job?.data?.appId,
    attemptsMade: job?.attemptsMade,
  }

  if (err instanceof AppError) {
    log.error(appErrorLogFields(err, base), 'Reindexação de documentos falhou')
    return
  }
  log.error(
    { ...base, ...jobFailureLogFields(err) },
    'Reindexação de documentos falhou',
  )
})

log.info({ event: 'worker.ready' }, 'Genesys worker is ready')
