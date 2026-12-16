import type { Request, Response } from 'express'
import { z } from 'zod'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { genesysError } from '../../errors/catalog'
import type { GenesysOrgConfigRepository } from '../../domain/repositories/genesys-org-config.repository'
import type { IdentityIndexRepository } from '../../domain/repositories/identity.repository'
import type { WhatsappDispatchRepository } from '../../domain/repositories/whatsapp-dispatch.repository'
import {
  toTemplateView,
  type WhatsappTemplateView,
} from '../../domain/whatsapp-template'
import { GenesysClient } from '../../infra/clients/genesys.client'
import type { GenesysWhatsappStatusJob } from '../../infra/queue/genesys-whatsapp-status.queue'
import {
  assertWhatsappConfigured,
  sendWhatsappTemplate,
} from '../../application/send-whatsapp-template'
import { findCardDocument } from '../../application/find-card-document'
import { hasPhone, readCardPhones } from '../../application/read-card-phones'
import { resolveAppId } from '../../main/make-genesys-deps'

/** Aberta por qualquer usuário do card: sem configuração vira aviso, não erro. */
export class ListWhatsappTemplatesController extends Controller {
  constructor(private readonly configs: GenesysOrgConfigRepository) {
    super()
  }

  async perform(req: Request, _res: Response): Promise<httpResponse> {
    const config = await this.configs.findByAppId(await resolveAppId(req))

    try {
      assertWhatsappConfigured(config)
    } catch {
      return this.ok({ configured: false, sender: null, templates: [] })
    }

    const templates = (await new GenesysClient(config).listMessagingTemplates())
      .map(toTemplateView)
      .filter((t): t is WhatsappTemplateView => t !== null)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))

    return this.ok({
      configured: true,
      sender: config.whatsappIntegrationName,
      templates,
    })
  }
}

const sendSchema = z.object({
  idempotencyKey: z.string().uuid(),
  ownerTypeId: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
  ]),
  ownerId: z.coerce.number().int().positive(),
  phone: z.string().min(8).max(64),
  responseId: z.string().min(1).max(64),
  parameters: z
    .array(z.object({ id: z.string().max(16), value: z.string().max(1024) }))
    .max(30),
  campaign: z.string().trim().max(120).nullable().optional(),
})

export class SendWhatsappTemplateController extends Controller {
  constructor(
    private readonly bitrix: BitrixMethodCaller,
    private readonly configs: GenesysOrgConfigRepository,
    private readonly dispatches: WhatsappDispatchRepository,
    private readonly identities: IdentityIndexRepository,
    private readonly enqueueStatus: (
      job: GenesysWhatsappStatusJob,
    ) => Promise<void>,
    private readonly userBitrix: BitrixMethodCaller | null,
  ) {
    super()
  }

  async perform(req: Request, _res: Response): Promise<httpResponse> {
    const appId = await resolveAppId(req)
    const input = sendSchema.parse(req.body)
    const config = await this.configs.findByAppId(appId)
    assertWhatsappConfigured(config)

    const ownerId = String(input.ownerId)
    const bitrixUserId = req.bitrixUserId ?? null

    // A aba só oferece telefones do card; sem conferir aqui, a API enviaria a qualquer número.
    const phones = await readCardPhones(
      this.userBitrix,
      input.ownerTypeId,
      ownerId,
    )
    if (!hasPhone(phones, input.phone)) {
      throw genesysError('genesys.whatsapp.number_not_in_card')
    }

    const result = await sendWhatsappTemplate(
      appId,
      {
        config,
        genesys: new GenesysClient(config),
        bitrix: this.bitrix,
        dispatches: this.dispatches,
        findDocument: () =>
          findCardDocument(
            { bitrix: this.bitrix, identities: this.identities },
            appId,
            input.ownerTypeId,
            ownerId,
          ),
        findUserName: () => findUserName(this.bitrix, bitrixUserId),
        enqueueStatus: (dispatchId, sent) =>
          this.enqueueStatus({ appId, dispatchId, sent }),
      },
      {
        idempotencyKey: input.idempotencyKey,
        ownerTypeId: input.ownerTypeId,
        ownerId,
        phone: input.phone,
        responseId: input.responseId,
        parameters: input.parameters,
        campaign: input.campaign || null,
        bitrixUserId,
      },
    )

    return this.ok(result)
  }
}

/** Para a tela de configuração escolher o número remetente. */
export class ListWhatsappIntegrationsController extends Controller {
  constructor(private readonly configs: GenesysOrgConfigRepository) {
    super()
  }

  async perform(req: Request, _res: Response): Promise<httpResponse> {
    const config = await this.configs.findByAppId(await resolveAppId(req))
    if (!config?.clientId || !config.clientSecret) {
      throw genesysError('genesys.whatsapp.not_configured')
    }

    const integrations = await new GenesysClient({
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      region: config.region,
    }).listWhatsappIntegrations()

    return this.ok(
      integrations.map(i => ({
        id: i.id,
        name: i.name,
        phoneNumber: i.phoneNumber ?? null,
        status: i.status ?? null,
      })),
    )
  }
}

type UserRow = { NAME?: string; LAST_NAME?: string }

async function findUserName(
  bitrix: BitrixMethodCaller,
  userId: string | null,
): Promise<string | null> {
  if (!userId) return null

  const res = (await bitrix.callMethod('user.get', { ID: userId })) as
    | UserRow[]
    | { result?: UserRow[] }
  const user = (Array.isArray(res) ? res : (res?.result ?? []))[0]
  const name = [user?.NAME, user?.LAST_NAME].filter(Boolean).join(' ').trim()

  return name || null
}
