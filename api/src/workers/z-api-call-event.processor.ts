import {
  noopJobLog,
  type AppendJobLog,
} from '@/modules/thinkzap/domain/ports/job-log.port'
import { makeProcessCallEvent } from '@/modules/thinkzap/main/calls/make-process-call-event'
import { ReceivedMessageEvent } from '@/shared/infra/handlers/z-api/z-api'

/** Aviso de fim de ligação: encerra o que ficou aberto e anexa a gravação. */
export async function processZApiCallEvent(
  event: ReceivedMessageEvent,
  deps: { appendJobLog: AppendJobLog } = { appendJobLog: noopJobLog },
) {
  const outcome = await makeProcessCallEvent().execute(event)
  // Nunca o corpo do aviso: o link da gravação abre sem senha.
  await deps.appendJobLog(
    `${event.notification} | callId=${event.callId} | ${outcome}`,
  )
}
