import { Request } from 'express'
import { z } from 'zod'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import { apiLogger } from '@/shared/infra/logger'
import type {
  CallCardResult,
  CrmPhoneClick,
} from '../../application/show-call-card'

const eventSchema = z.object({
  event: z.literal('ONEXTERNALCALLSTART'),
  data: z.object({
    USER_ID: z.string().min(1),
    LINE_NUMBER: z.string().default(''),
    CALL_ID: z.string().min(1),
  }),
  auth: z.object({
    domain: z.string().min(1),
    access_token: z.string().min(1),
  }),
})

/**
 * `POST /api/genesys-calls/events/external-call-start`
 *
 * Responde 200 mesmo sem tratar: o Bitrix desativa handler de evento que erra
 * em sequência, e aqui não há o que o reenvio conserte.
 */
export class GenesysExternalCallStartController extends Controller {
  constructor(
    private readonly show: (click: CrmPhoneClick) => Promise<CallCardResult>,
  ) {
    super()
  }

  async perform(req: Request): Promise<httpResponse> {
    const parsed = eventSchema.safeParse(req.body)
    if (!parsed.success) return this.ok({ handled: false })
    const { data, auth } = parsed.data

    try {
      const result = await this.show({
        domain: auth.domain,
        accessToken: auth.access_token,
        userId: data.USER_ID,
        lineNumber: data.LINE_NUMBER,
        callId: data.CALL_ID,
      })
      if (!result.handled && result.reason !== 'other_line') {
        apiLogger.warn(
          { app: 'genesys', domain: auth.domain, reason: result.reason },
          'Clique no telefone do CRM não abriu o card de chamada',
        )
      }
      return this.ok(result)
    } catch (error) {
      // Só a mensagem: o erro do axios carrega o access token na requisição.
      apiLogger.warn(
        {
          app: 'genesys',
          domain: auth.domain,
          reason: error instanceof Error ? error.message : String(error),
        },
        'Falha ao abrir o card de chamada do Genesys',
      )
      return this.ok({ handled: false })
    }
  }
}
