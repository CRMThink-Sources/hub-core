import { isAxiosError } from 'axios'
import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { isAppError } from '@/shared/domain/errors/app-error'
import { apiLogger } from '@/shared/infra/logger'
import { genesysError, logGenesysError } from '../errors/catalog'
import type { GenesysOrgConfig } from '../domain/repositories/genesys-org-config.repository'
import type {
  WhatsappDispatch,
  WhatsappDispatchRepository,
} from '../domain/repositories/whatsapp-dispatch.repository'
import {
  isValidParameterValue,
  renderTemplateBody,
  toTemplateView,
  toWhatsappAddress,
} from '../domain/whatsapp-template'
import type {
  GenesysClient,
  SentMessage,
} from '../infra/clients/genesys.client'
import { buildWhatsappActivity } from './build-whatsapp-activity'
import {
  buildDispatchAttributes,
  saveDispatchAttributes,
} from './save-dispatch-attributes'

const SEND_FAILED = 'send_failed'
const SEND_UNKNOWN = 'send_unknown'
const PENDING = 'pending'
/** Envio que segue `pending` além disso morreu no meio: não dá para saber se saiu. */
const STALE_PENDING_MS = 2 * 60_000
const RECORD_ATTEMPTS = 3

export type SendWhatsappTemplateInput = {
  idempotencyKey: string
  ownerTypeId: number
  ownerId: string
  phone: string
  responseId: string
  parameters: { id: string; value: string }[]
  campaign: string | null
  bitrixUserId: string | null
}

export type SendWhatsappTemplateDeps = {
  config: GenesysOrgConfig | null
  genesys: Pick<
    GenesysClient,
    | 'listMessagingTemplates'
    | 'sendTemplate'
    | 'getMessagingConversation'
    | 'patchParticipantAttributes'
  >
  bitrix: BitrixMethodCaller
  dispatches: WhatsappDispatchRepository
  findDocument: () => Promise<string | null>
  findUserName: () => Promise<string | null>
  /** `sent` vai junto: se o banco não gravou o envio, o job grava. */
  enqueueStatus: (dispatchId: string, sent: SentMessage) => Promise<void>
}

export type SendWhatsappTemplateResult = {
  dispatchId: string
  messageId: string | null
  status: string
  activityId: string | null
}

export function assertWhatsappConfigured(
  config: GenesysOrgConfig | null,
): asserts config is GenesysOrgConfig & {
  clientId: string
  clientSecret: string
  whatsappIntegrationId: string
} {
  if (
    !config?.clientId ||
    !config.clientSecret ||
    !config.whatsappIntegrationId
  ) {
    throw genesysError('genesys.whatsapp.not_configured')
  }
}

/**
 * Depois do 202 do Genesys a mensagem já saiu: atributos e atividade falhando
 * não desfazem o envio, só ficam para o job de status completar.
 */
export async function sendWhatsappTemplate(
  appId: string,
  deps: SendWhatsappTemplateDeps,
  input: SendWhatsappTemplateInput,
): Promise<SendWhatsappTemplateResult> {
  assertWhatsappConfigured(deps.config)
  const fromAddress = deps.config.whatsappIntegrationId

  const previous = await deps.dispatches.findByIdempotencyKey(
    appId,
    input.idempotencyKey,
  )
  if (previous) {
    // Recusa do Genesys é resposta definitiva: repetir a chave tem que reenviar.
    if (previous.status !== SEND_FAILED) return toResult(markStale(previous))
    await deps.dispatches.releaseFailedKey(previous)
  }

  const template = (await deps.genesys.listMessagingTemplates())
    .filter(t => t.id === input.responseId)
    .map(toTemplateView)[0]
  if (!template) throw genesysError('genesys.whatsapp.template_not_found')

  const values = Object.fromEntries(
    input.parameters.map(p => [p.id, p.value.trim()]),
  )
  const bodyParameters = template.variables.map(v => ({
    id: v.id,
    value: values[v.id] ?? '',
  }))
  if (!bodyParameters.every(p => isValidParameterValue(p.value))) {
    throw genesysError('genesys.whatsapp.invalid_parameter')
  }

  const toAddress = toWhatsappAddress(input.phone)
  if (!toAddress) throw genesysError('genesys.whatsapp.invalid_address')

  const [document, responsible] = await Promise.all([
    deps.findDocument().catch(() => null),
    deps.findUserName().catch(() => null),
  ])

  const created = await deps.dispatches.create(appId, {
    idempotencyKey: input.idempotencyKey,
    responseId: template.id,
    templateName: template.metaName,
    toAddress,
    body: renderTemplateBody(template.body, values),
    ownerTypeId: input.ownerTypeId,
    ownerId: input.ownerId,
    bitrixUserId: input.bitrixUserId,
    attributes: buildDispatchAttributes({
      templateName: template.metaName,
      campaign: input.campaign,
      document,
      responsible,
    }),
  })
  if (!created) {
    // Corrida com outra requisição da mesma tentativa: quem gravou primeiro envia.
    const winner = await deps.dispatches.findByIdempotencyKey(
      appId,
      input.idempotencyKey,
    )
    if (winner) return toResult(winner)
    throw genesysError('genesys.api.request_failed')
  }

  let sent: SentMessage
  try {
    sent = await deps.genesys.sendTemplate({
      fromAddress,
      toAddress,
      responseId: template.id,
      bodyParameters,
    })
  } catch (error) {
    const unconfirmed = isUnconfirmed(error)
    await deps.dispatches.update(created.id, {
      status: unconfirmed ? SEND_UNKNOWN : SEND_FAILED,
      errorMessage: error instanceof Error ? error.message : String(error),
    })
    throw unconfirmed
      ? genesysError('genesys.whatsapp.send_unconfirmed', error)
      : error
  }

  // Daqui em diante a mensagem já saiu: falha de banco nunca vira `send_failed`.
  let dispatch = await recordSent(deps, created, sent)

  dispatch = await trySaveAttributes(deps, dispatch)
  dispatch = await tryCreateActivity(deps, dispatch)

  await deps
    .enqueueStatus(dispatch.id, sent)
    .catch((err: unknown) =>
      apiLogger.warn(
        { err, dispatchId: dispatch.id },
        'Falha ao agendar acompanhamento do WhatsApp',
      ),
    )

  return toResult(dispatch)
}

/**
 * O banco falhar aqui não pode virar "não enviado": o agente reenviaria e o
 * cliente receberia duas vezes. Sem gravar, o envio volta como enviado e o erro
 * fica no log com o id da mensagem para conciliar.
 */
async function recordSent(
  deps: SendWhatsappTemplateDeps,
  created: WhatsappDispatch,
  sent: SentMessage,
): Promise<WhatsappDispatch> {
  const patch = {
    messageId: sent.id,
    conversationId: sent.conversationId,
    status: 'queued',
  }

  for (let attempt = 1; ; attempt++) {
    try {
      return await deps.dispatches.update(created.id, patch)
    } catch (err) {
      if (attempt >= RECORD_ATTEMPTS) {
        apiLogger.error(
          { err, dispatchId: created.id, messageId: sent.id },
          'WhatsApp enviado, mas o registro do envio não foi gravado',
        )
        return { ...created, ...patch }
      }
      await new Promise(resolve => setTimeout(resolve, 200 * attempt))
    }
  }
}

async function trySaveAttributes(
  deps: SendWhatsappTemplateDeps,
  dispatch: WhatsappDispatch,
): Promise<WhatsappDispatch> {
  if (!dispatch.messageId || !dispatch.conversationId) return dispatch

  try {
    const outcome = await saveDispatchAttributes(deps.genesys, {
      conversationId: dispatch.conversationId,
      messageId: dispatch.messageId,
      attributes: dispatch.attributes,
    })
    if (outcome !== 'saved') return dispatch

    return await deps.dispatches.update(dispatch.id, {
      attributesSavedAt: new Date(),
    })
  } catch (err) {
    // O job de status tenta de novo enquanto `attributesSavedAt` for nulo.
    logGenesysError(
      apiLogger,
      'genesys.whatsapp.attributes_failed',
      { err, dispatchId: dispatch.id, messageId: dispatch.messageId },
      { msg: 'Atributos do disparo não gravados — job tenta de novo' },
    )
    return dispatch
  }
}

async function tryCreateActivity(
  deps: SendWhatsappTemplateDeps,
  dispatch: WhatsappDispatch,
): Promise<WhatsappDispatch> {
  if (!dispatch.messageId) return dispatch

  try {
    const res = (await deps.bitrix.callMethod(
      'crm.activity.configurable.add',
      buildWhatsappActivity({ ...dispatch, messageId: dispatch.messageId }),
    )) as (CreatedActivity & { result?: CreatedActivity }) | undefined

    const id = res?.result?.activity?.id ?? res?.activity?.id
    if (id == null) return dispatch

    return await deps.dispatches.update(dispatch.id, {
      activityId: String(id),
    })
  } catch (err) {
    apiLogger.warn(
      { err, dispatchId: dispatch.id },
      'Mensagem enviada, mas a atividade não foi criada no card',
    )
    return dispatch
  }
}

type CreatedActivity = { activity?: { id?: string | number } }

/**
 * Só a resposta 4xx do Genesys garante que nada saiu. Sem resposta (timeout,
 * rede) ou 5xx a mensagem pode ter sido aceita: reenviar duplicaria.
 */
function isUnconfirmed(error: unknown): boolean {
  if (!isAppError(error) || error.errorCode !== 'genesys.api.request_failed') {
    return false
  }
  // 2xx sem id da mensagem: o Genesys aceitou algo que não sabemos rastrear.
  if (error.cause === undefined) return true

  const cause = error.cause
  // Falha ao pegar o token acontece antes do envio.
  if (!isAxiosError(cause) || cause.config?.url?.includes('/oauth/token')) {
    return false
  }
  const status = cause.response?.status
  return status === undefined || status >= 500
}

function markStale(dispatch: WhatsappDispatch): WhatsappDispatch {
  const stale =
    dispatch.status === PENDING &&
    Date.now() - dispatch.createdAt.getTime() > STALE_PENDING_MS
  return stale ? { ...dispatch, status: SEND_UNKNOWN } : dispatch
}

function toResult(dispatch: WhatsappDispatch): SendWhatsappTemplateResult {
  return {
    dispatchId: dispatch.id,
    messageId: dispatch.messageId,
    status: dispatch.status,
    activityId: dispatch.activityId,
  }
}
