import { Request } from 'express'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import { GetInstalledAppRepository } from '@/shared/domain/repositories/instaled-app/get-installed-app.repository'
import type { PremiumAccess } from '@/shared/platform/premium-access'

/** Se o portal pode usar os recursos Premium, para o front travar o que não pode. */
export class GetPremiumController extends Controller {
  constructor(
    private readonly installedAppRepository: GetInstalledAppRepository,
    private readonly premiumAccess: PremiumAccess,
    private readonly freeImportLimit: number,
  ) {
    super()
  }

  async perform(req: Request): Promise<httpResponse> {
    const app = await this.installedAppRepository.getByAppCodeAndDomainId(
      req.appId as string,
      req.domainId as string,
    )
    if (!app) return this.notFound(new Error('App not found'))

    return this.ok({
      premium: await this.premiumAccess(app),
      freeImportLimit: this.freeImportLimit,
    })
  }
}
