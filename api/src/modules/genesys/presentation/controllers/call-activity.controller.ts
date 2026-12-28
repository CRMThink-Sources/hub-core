import type { Request, Response } from 'express'
import { z } from 'zod'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import { apiLogger } from '@/shared/infra/logger'
import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { registerCallActivity } from '../../application/register-call-activity'
import { resolveAppId } from '../../main/make-genesys-deps'
import { assertCallFromCard } from '../../application/assert-call-from-card'
import type { GenesysOrgConfigRepository } from '../../domain/repositories/genesys-org-config.repository'
import { GenesysClient } from '../../infra/clients/genesys.client'
import type { GenesysCallEnrichmentJob } from '../../infra/queue/genesys-call-enrichment.queue'

// Lead, deal, contato e empresa: os únicos cards onde o widget é aberto.
const callSchema = z.object({
  ownerTypeId: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
  ]),
  ownerId: z.coerce.number().int().positive(),
  conversationId: z.string().uuid(),
  direction: z.enum(['Inbound', 'Outbound']),
  phone: z.string().max(64).nullable(),
  /** Segundo número que a aba vê; só entra na conferência com o card. */
  calledNumber: z.string().max(64).nullable().optional(),
  remoteName: z.string().max(255).nullable(),
  connectedTime: z.string().datetime().nullable(),
  durationSeconds: z.number().min(0).max(86_400),
})

export class RegisterCallActivityController extends Controller {
  constructor(
    private readonly bitrix: BitrixMethodCaller,
    private readonly enqueueEnrichment: (
      job: GenesysCallEnrichmentJob,
    ) => Promise<void>,
    private readonly withLock: <T>(
      key: string,
      fn: () => Promise<T>,
    ) => Promise<T>,
    private readonly configs: GenesysOrgConfigRepository,
    private readonly userBitrix: BitrixMethodCaller | null,
  ) {
    super()
  }

  async perform(req: Request, _res: Response): Promise<httpResponse> {
    const appId = await resolveAppId(req)
    const { calledNumber, ...call } = callSchema.parse(req.body)

    const config = await this.configs.findByAppId(appId)
    const genesys =
      config?.clientId && config.clientSecret
        ? new GenesysClient({
            clientId: config.clientId,
            clientSecret: config.clientSecret,
            region: config.region,
          })
        : null
    await assertCallFromCard({ userBitrix: this.userBitrix, genesys }, call, [
      call.phone,
      calledNumber,
    ])

    const result = await this.withLock(
      `${appId}:${call.ownerTypeId}:${call.ownerId}:${call.conversationId}`,
      () => registerCallActivity(this.bitrix, call),
    )

    if (result.created && result.activityId != null) {
      // O card básico já está gravado; falhar aqui só tira os detalhes.
      await this.enqueueEnrichment({
        appId,
        activityId: result.activityId,
        call,
      }).catch((err: unknown) =>
        apiLogger.warn(
          { err, conversationId: call.conversationId },
          'Falha ao agendar enriquecimento da ligação',
        ),
      )
    }

    return this.ok(result)
  }
}
