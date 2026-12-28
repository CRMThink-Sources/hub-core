import { Request } from 'express'
import { z } from 'zod'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import type { CallAgentAccess } from '@/modules/thinkzap/application/calls/call-agent-access'
import type { CallTelephony } from '@/modules/thinkzap/application/calls/call-telephony'

const credentialsSchema = z.object({
  domain: z.string().min(1),
  accessToken: z.string().min(1),
})

/**
 * `POST /api/thinkzap-calls/lines` — linhas que o usuário atende. Devolve só id e
 * nome: a credencial da linha nunca sai do servidor.
 */
export class ListCallLinesController extends Controller {
  constructor(private readonly access: CallAgentAccess) {
    super()
  }

  async perform(req: Request): Promise<httpResponse> {
    const agent = await this.access.authenticate(
      credentialsSchema.parse(req.body),
    )
    const lines = await this.access.listLines(agent)

    return this.ok({
      lines: lines.map(({ subscriptionItemId, name, instanceId }) => ({
        subscriptionItemId,
        name,
        instanceId,
      })),
    })
  }
}

export type CallTokenGateway = {
  getCallToken(instanceId: string, instanceToken: string): Promise<string>
}

/** `POST /api/thinkzap-calls/lines/:itemId/token` — token de uma conexão. */
export class CreateCallTokenController extends Controller {
  constructor(
    private readonly access: CallAgentAccess,
    private readonly tokens: CallTokenGateway,
  ) {
    super()
  }

  async perform(req: Request): Promise<httpResponse> {
    const agent = await this.access.authenticate(
      credentialsSchema.parse(req.body),
    )
    const line = await this.access.assertLine(agent, String(req.params.itemId))
    const token = await this.tokens.getCallToken(
      line.instanceId,
      line.instanceToken,
    )

    return this.ok({ token })
  }
}

const callEventSchema = credentialsSchema.extend({
  subscriptionItemId: z.string().min(1),
  zapiCallId: z.string().min(1),
  phone: z.string().regex(/\d{8}/),
})
const outgoingSchema = callEventSchema.extend({
  bitrixCallId: z.string().min(1),
  zapiCallId: z.string().min(1).optional(),
})
const endSchema = credentialsSchema.extend({
  refused: z.boolean().default(false),
  dismissed: z.boolean().default(false),
})

type TelephonyFactory = (accessToken: string, domain: string) => CallTelephony

/** Base das rotas de evento: a identidade vem antes de qualquer efeito. */
abstract class CallEventController extends Controller {
  constructor(
    private readonly access: CallAgentAccess,
    private readonly telephonyFor: TelephonyFactory,
  ) {
    super()
  }

  protected async context(body: z.infer<typeof credentialsSchema>) {
    const agent = await this.access.authenticate(body)
    return {
      agent,
      telephony: this.telephonyFor(body.accessToken, agent.domain),
    }
  }
}

/** `POST /api/thinkzap-calls/calls/incoming` */
export class IncomingCallController extends CallEventController {
  async perform(req: Request): Promise<httpResponse> {
    const body = callEventSchema.parse(req.body)
    const { agent, telephony } = await this.context(body)
    return this.ok(await telephony.incoming(agent, body))
  }
}

/** `POST /api/thinkzap-calls/calls/outgoing` */
export class OutgoingCallController extends CallEventController {
  async perform(req: Request): Promise<httpResponse> {
    const body = outgoingSchema.parse(req.body)
    const { agent, telephony } = await this.context(body)
    return this.ok(await telephony.outgoing(agent, body))
  }
}

/** `POST /api/thinkzap-calls/calls/:callId/active` */
export class ActiveCallController extends CallEventController {
  async perform(req: Request): Promise<httpResponse> {
    const body = credentialsSchema.parse(req.body)
    const { agent, telephony } = await this.context(body)
    await telephony.active(agent, String(req.params.callId))
    return this.ok({})
  }
}

/** `POST /api/thinkzap-calls/calls/:callId/end` */
export class EndCallController extends CallEventController {
  async perform(req: Request): Promise<httpResponse> {
    const body = endSchema.parse(req.body)
    const { agent, telephony } = await this.context(body)
    return this.ok(await telephony.end(agent, String(req.params.callId), body))
  }
}
