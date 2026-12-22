import { Request } from 'express'
import { z } from 'zod'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import type { CallAgentAccess } from '@/modules/thinkzap/application/calls/call-agent-access'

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
