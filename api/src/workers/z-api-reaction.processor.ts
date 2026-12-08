import {
  noopJobLog,
  type AppendJobLog,
} from '@/modules/thinkzap/domain/ports/job-log.port'
import { makeReplicateZApiReactionToBitrix } from '@/modules/thinkzap/main/make-replicate-z-api-reaction'
import { ReceivedMessageEvent } from '@/shared/infra/handlers/z-api/z-api'

/** Reação do contato a uma mensagem, replicada no chat do canal aberto do Bitrix. */
export async function processZApiReaction(
  event: ReceivedMessageEvent,
  deps: { appendJobLog: AppendJobLog } = { appendJobLog: noopJobLog },
) {
  await makeReplicateZApiReactionToBitrix().execute(event, deps)
}
