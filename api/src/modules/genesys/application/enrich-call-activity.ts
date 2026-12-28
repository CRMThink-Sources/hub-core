import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { AppError } from '@/shared/domain/errors/app-error'
import type {
  GenesysClient,
  GenesysRecordingMetadata,
} from '../infra/clients/genesys.client'
import {
  buildCallActivity,
  type CallActivityInput,
} from './register-call-activity'
import { summarizeCall } from './summarize-call'

export type EnrichCallActivityInput = {
  activityId: string | number
  call: CallActivityInput
}

export type EnrichOutcome = 'updated' | 'not_ready' | 'unavailable'

/**
 * `force` é a última tentativa: grava o que houver em vez de esperar a
 * tabulação, que pode nunca vir (agente fechou o pós-atendimento sem código).
 */
export async function enrichCallActivity(
  deps: {
    bitrix: BitrixMethodCaller
    genesys: Pick<
      GenesysClient,
      'getConversation' | 'getConversationDetails' | 'getRecordingMetadata'
    >
  },
  input: EnrichCallActivityInput,
  options: { force: boolean },
): Promise<EnrichOutcome> {
  const { conversationId } = input.call
  const [conversation, details, recordings] = await Promise.all([
    deps.genesys.getConversation(conversationId),
    deps.genesys.getConversationDetails(conversationId),
    deps.genesys
      .getRecordingMetadata(conversationId)
      .catch(withoutRecordingPermission),
  ])

  const { ready, summary } = summarizeCall(conversation, details, recordings)

  if (!ready && !options.force) return 'not_ready'
  if (!conversation && !details) return 'unavailable'

  // Tipo e origem são fixados no `add`; reenviá-los no update dá WRONG_FIELD_VALUE.
  const { layout } = buildCallActivity(input.call, summary)
  await deps.bitrix.callMethod('crm.activity.configurable.update', {
    id: input.activityId,
    fields: { completed: true },
    layout,
  })

  return 'updated'
}

/** Permissão de gravação é opcional: sem ela o card sai sem o player, não falha. */
function withoutRecordingPermission(
  error: unknown,
): GenesysRecordingMetadata[] | null {
  if (
    error instanceof AppError &&
    error.errorCode === 'genesys.auth.missing_permission'
  ) {
    return null
  }
  throw error
}
