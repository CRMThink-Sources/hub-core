import type { Request, Response } from 'express'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import { env } from '@/config/env'
import type { GenesysOrgConfigRepository } from '../../domain/repositories/genesys-org-config.repository'
import { resolveAppId } from '../../main/make-genesys-deps'

/** Separado de `/config`: o widget é aberto por qualquer usuário e não vê segredo. */
export class GetWidgetConfigController extends Controller {
  constructor(private readonly configs: GenesysOrgConfigRepository) {
    super()
  }

  async perform(req: Request, _res: Response): Promise<httpResponse> {
    const config = await this.configs.findByAppId(await resolveAppId(req))
    const region = config?.region ?? env.genesys.defaultRegion

    return this.ok({
      region,
      pefAppName: config?.pefAppName ?? null,
      // `embeddableFramework.html`, não `index.html`: aquele é o stand-alone de
      // desenvolvimento, e a Genesys recusa com "stand-alone client is not supported".
      embedUrl: `https://apps.${region}/crm/embeddableFramework.html`,
      // `appName` tem default no framework.js — só a região é indispensável.
      ready: Boolean(config?.region),
    })
  }
}
