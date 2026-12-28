import type { Request, Response } from 'express'
import { z } from 'zod'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import { env } from '@/config/env'
import { saveOrgConfig } from '../../application/save-org-config'
import type {
  GenesysOrgConfig,
  GenesysOrgConfigRepository,
} from '../../domain/repositories/genesys-org-config.repository'
import { resolveAppId } from '../../main/make-genesys-deps'

/** Fechada: região é host, e typo em host chega disfarçado de credencial inválida. */
const REGIONS = [
  'sae1.pure.cloud',
  'mypurecloud.com',
  'usw2.pure.cloud',
  'cac1.pure.cloud',
  'mypurecloud.ie',
  'euw2.pure.cloud',
  'mypurecloud.de',
  'aps1.pure.cloud',
  'apne2.pure.cloud',
  'mypurecloud.jp',
  'mypurecloud.com.au',
] as const

const emptyToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value

const saveSchema = z.object({
  region: z.enum(REGIONS),
  pefAppName: z.preprocess(emptyToNull, z.string().trim().nullable()),
  clientId: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  clientSecret: z.preprocess(
    emptyToNull,
    z.string().trim().nullable().optional(),
  ),
  /** Ausente mantém o gravado; vazio desliga o WhatsApp. */
  whatsappIntegrationId: z.preprocess(
    emptyToNull,
    z.string().trim().max(64).nullable().optional(),
  ),
})

/** Sem o secret, nem mascarado: devolver parte dele só ajuda quem tem o resto. */
type OrgConfigView = {
  configured: boolean
  region: string
  pefAppName: string | null
  /** A metade de servidor é opcional e tem estado próprio. */
  serverCredentials: boolean
  clientId: string | null
  orgId: string | null
  orgName: string | null
  verifiedAt: string | null
  inboundToken: string | null
  whatsappIntegrationId: string | null
  whatsappIntegrationName: string | null
}

function toView(config: GenesysOrgConfig | null): OrgConfigView {
  if (!config) {
    return {
      configured: false,
      region: env.genesys.defaultRegion,
      pefAppName: null,
      serverCredentials: false,
      clientId: null,
      orgId: null,
      orgName: null,
      verifiedAt: null,
      inboundToken: null,
      whatsappIntegrationId: null,
      whatsappIntegrationName: null,
    }
  }

  return {
    configured: true,
    region: config.region,
    pefAppName: config.pefAppName,
    serverCredentials: Boolean(config.clientSecret),
    clientId: config.clientId,
    orgId: config.orgId,
    orgName: config.orgName,
    verifiedAt: config.verifiedAt?.toISOString() ?? null,
    inboundToken: config.inboundToken,
    whatsappIntegrationId: config.whatsappIntegrationId,
    whatsappIntegrationName: config.whatsappIntegrationName,
  }
}

export class GetOrgConfigController extends Controller {
  constructor(private readonly configs: GenesysOrgConfigRepository) {
    super()
  }

  async perform(req: Request, _res: Response): Promise<httpResponse> {
    const appId = await resolveAppId(req)

    return this.ok(toView(await this.configs.findByAppId(appId)))
  }
}

export class SaveOrgConfigController extends Controller {
  constructor(private readonly configs: GenesysOrgConfigRepository) {
    super()
  }

  async perform(req: Request, _res: Response): Promise<httpResponse> {
    const appId = await resolveAppId(req)
    const input = saveSchema.parse(req.body)

    const saved = await saveOrgConfig({ configs: this.configs }, appId, {
      region: input.region,
      pefAppName: input.pefAppName,
      clientId: input.clientId,
      clientSecret: input.clientSecret,
      whatsappIntegrationId: input.whatsappIntegrationId,
    })

    return this.ok(toView(saved))
  }
}

export const GENESYS_REGIONS = REGIONS
