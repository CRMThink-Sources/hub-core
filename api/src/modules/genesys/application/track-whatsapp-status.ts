import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import type {
  WhatsappDispatch,
  WhatsappDispatchRepository,
} from '../domain/repositories/whatsapp-dispatch.repository'
import {
  FINAL_MESSAGE_STATUSES,
  isFailedStatus,
} from '../domain/whatsapp-template'
import type { GenesysClient } from '../infra/clients/genesys.client'
import {
  buildWhatsappActivity,
  buildWhatsappActivityLayout,
  GENESYS_WHATSAPP_ORIGINATOR,
} from './build-whatsapp-activity'
import { saveDispatchAttributes } from './save-dispatch-attributes'

export type TrackWhatsappDeps = {
  genesys: Pick<
    GenesysClient,
    'getMessage' | 'getMessagingConversation' | 'patchParticipantAttributes'
  >
  bitrix: BitrixMethodCaller
  dispatches: WhatsappDispatchRepository
}

export type TrackOutcome = {
  dispatch: WhatsappDispatch
  final: boolean
  /** Falhas de atributo/atividade ficam para a próxima tentativa, não derrubam o status. */
  pendingSideEffects: boolean
}

export async function trackWhatsappStatus(
  deps: TrackWhatsappDeps,
  initial: WhatsappDispatch,
): Promise<TrackOutcome> {
  let dispatch = initial
  const { messageId, conversationId } = dispatch
  if (!messageId || !conversationId) {
    return { dispatch, final: true, pendingSideEffects: false }
  }

  let pendingSideEffects = false

  // Os atributos ficam no participante da conversa, que o disparo mais novo
  // reaproveita: regravar os deste apagaria os dele.
  if (
    !dispatch.attributesSavedAt &&
    !(await deps.dispatches.hasNewerInConversation(dispatch))
  ) {
    const outcome = await saveDispatchAttributes(deps.genesys, {
      conversationId,
      messageId,
      attributes: dispatch.attributes,
    }).catch(() => null)

    if (outcome === 'saved') {
      dispatch = await deps.dispatches.update(dispatch.id, {
        attributesSavedAt: new Date(),
      })
    } else {
      pendingSideEffects = true
    }
  }

  const message = await deps.genesys.getMessage(conversationId, messageId)
  const status = message?.status ?? dispatch.status
  const errorMessage = isFailedStatus(status)
    ? ((await failureReason(deps.genesys, conversationId, messageId)) ??
      dispatch.errorMessage)
    : dispatch.errorMessage

  const changed =
    status !== dispatch.status || errorMessage !== dispatch.errorMessage

  // Card antes do banco: se o Bitrix falhar, o status segue diferente e o
  // job tenta de novo; gravando antes, o card ficaria no status velho.
  if (changed && dispatch.activityId) {
    // O job das respostas grava em paralelo: layout com a cópia velha apagaria as dele.
    const replies =
      (await deps.dispatches.findById(dispatch.id))?.replies ?? dispatch.replies
    // Tipo e origem são fixados no `add`; reenviá-los no update dá WRONG_FIELD_VALUE.
    await deps.bitrix.callMethod('crm.activity.configurable.update', {
      id: dispatch.activityId,
      fields: { completed: true },
      layout: buildWhatsappActivityLayout({
        ...dispatch,
        replies,
        status,
        errorMessage,
      }),
    })
  }
  if (changed) {
    dispatch = await deps.dispatches.update(dispatch.id, {
      status,
      errorMessage,
    })
  }

  if (!dispatch.activityId) {
    dispatch = await createActivity(deps, dispatch, messageId)
    if (!dispatch.activityId) pendingSideEffects = true
  }

  return {
    dispatch,
    final: FINAL_MESSAGE_STATUSES.has(dispatch.status),
    pendingSideEffects,
  }
}

/** O motivo não vem na mensagem: fica no participante `api` da conversa. */
async function failureReason(
  genesys: TrackWhatsappDeps['genesys'],
  conversationId: string,
  messageId: string,
): Promise<string | null> {
  const conversation = await genesys.getMessagingConversation(conversationId)

  for (const participant of conversation?.participants ?? []) {
    if (participant.purpose !== 'api') continue
    const match = participant.messages?.find(m => m.messageId === messageId)
    if (match?.errorInfo?.message) return match.errorInfo.message
  }
  return null
}

async function createActivity(
  deps: TrackWhatsappDeps,
  dispatch: WhatsappDispatch,
  messageId: string,
): Promise<WhatsappDispatch> {
  // O `add` do envio pode ter gravado e só a resposta se perdido.
  const existing = await findActivityId(deps.bitrix, dispatch, messageId)
  if (existing) {
    return deps.dispatches.update(dispatch.id, { activityId: existing })
  }

  const res = (await deps.bitrix
    .callMethod(
      'crm.activity.configurable.add',
      buildWhatsappActivity({ ...dispatch, messageId }),
    )
    .catch(() => null)) as
    | ({ activity?: { id?: string | number } } & {
        result?: { activity?: { id?: string | number } }
      })
    | null

  const id = res?.result?.activity?.id ?? res?.activity?.id
  if (id == null) return dispatch

  return deps.dispatches.update(dispatch.id, { activityId: String(id) })
}

type ActivityRow = { ID?: string | number; id?: string | number }

async function findActivityId(
  bitrix: BitrixMethodCaller,
  dispatch: WhatsappDispatch,
  messageId: string,
): Promise<string | null> {
  // Erro aqui sobe para o job: lido como "sem atividade", criaria outra.
  const res = (await bitrix.callMethod('crm.activity.list', {
    filter: {
      OWNER_TYPE_ID: dispatch.ownerTypeId,
      OWNER_ID: dispatch.ownerId,
      ORIGINATOR_ID: GENESYS_WHATSAPP_ORIGINATOR,
      ORIGIN_ID: messageId,
    },
    select: ['ID'],
  })) as ActivityRow[] | { result?: ActivityRow[] } | null

  const rows = Array.isArray(res) ? res : (res?.result ?? [])
  const id = rows[0]?.ID ?? rows[0]?.id
  return id == null ? null : String(id)
}
