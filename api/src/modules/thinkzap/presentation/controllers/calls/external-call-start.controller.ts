import { Request } from 'express'
import { z } from 'zod'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import type { StartOutboundCall } from '@/modules/thinkzap/application/calls/start-outbound-call'

const eventSchema = z.object({
  event: z.literal('ONEXTERNALCALLSTART'),
  data: z.object({
    USER_ID: z.string().min(1),
    LINE_NUMBER: z.string().default(''),
    CALL_ID: z.string().min(1),
    PHONE_NUMBER: z.string().default(''),
    PHONE_NUMBER_INTERNATIONAL: z.string().default(''),
  }),
  auth: z.object({
    domain: z.string().min(1),
    access_token: z.string().min(1),
  }),
})

/**
 * `POST /api/thinkzap-calls/events/external-call-start`
 *
 * Corpo que não serve responde 200: o Bitrix desativa handler de evento que erra
 * em sequência, e aqui não há o que o reenvio conserte.
 */
export class ExternalCallStartController extends Controller {
  constructor(private readonly start: Pick<StartOutboundCall, 'execute'>) {
    super()
  }

  async perform(req: Request): Promise<httpResponse> {
    const parsed = eventSchema.safeParse(req.body)
    if (!parsed.success) return this.ok({ handled: false })
    const { data, auth } = parsed.data

    return this.ok(
      await this.start.execute({
        domain: auth.domain,
        accessToken: auth.access_token,
        userId: data.USER_ID,
        lineNumber: data.LINE_NUMBER,
        bitrixCallId: data.CALL_ID,
        phone: data.PHONE_NUMBER_INTERNATIONAL || data.PHONE_NUMBER,
      }),
    )
  }
}
