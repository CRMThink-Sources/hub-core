import type { Request, Response } from 'express'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { env } from '@/config/env'
import { checkPortalRegistration } from '../../application/check-portal-registration'
import type { GenesysOrgConfigRepository } from '../../domain/repositories/genesys-org-config.repository'
import { resolveAppId } from '../../main/make-genesys-deps'

/** Separa "sem interação ainda" de "setup incompleto": na tela são o mesmo vazio. */
export class GetSetupStatusController extends Controller {
  constructor(
    private readonly bitrix: BitrixMethodCaller,
    private readonly configs: GenesysOrgConfigRepository,
  ) {
    super()
  }

  async perform(req: Request, _res: Response): Promise<httpResponse> {
    const portal = await checkPortalRegistration(this.bitrix)
    const config = await this.configs.findByAppId(await resolveAppId(req))

    return this.ok({
      appId: req.appId,
      domainId: req.domainId,
      region: config?.region ?? env.genesys.defaultRegion,
      orgName: config?.orgName ?? null,
      // Do portal, não da env: a env diz o que deveria ter sido registrado.
      placementBound: portal.complete,
      missingPlacements: portal.missingPlacements,
      activityTypeRegistered: portal.activityTypeRegistered,
      // No modo PEF basta a região gravada; com credencial de servidor, só conta
      // depois de validada — gravado ≠ funcionando.
      genesysConfigured: config != null,
      serverCredentials: Boolean(config?.clientSecret),
    })
  }
}
