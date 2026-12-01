import { Request } from 'express'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import { GetInstalledAppRepository } from '@/shared/domain/repositories/instaled-app/get-installed-app.repository'
import { ClickSignSettingsRepository } from '../../domain/repositories/clicksign-settings.repository'
import { clicksignError } from '../../errors/catalog'
import type { PremiumAccess } from '../../application/premium-features'
import type { FreeDocumentQuota } from '../../application/free-document-quota'
import { safeErrorMessage } from '../../infra/clients/clicksign-error'
import { apiLogger } from '@/shared/infra/logger'

const EMPTY = {
  fields: null,
  verifySettings: null,
  contactSettings: null,
  dealSettings: null,
  groups: null,
}

export class GetSettingsController extends Controller {
  constructor(
    private readonly installedAppRepository: GetInstalledAppRepository,
    private readonly settings: ClickSignSettingsRepository,
    private readonly premiumAccess: PremiumAccess,
    private readonly quota: Pick<FreeDocumentQuota, 'usage'>,
  ) {
    super()
  }

  async perform(req: Request): Promise<httpResponse> {
    const appCodeId = req.appId as string
    const domainId = req.domainId as string

    const app = await this.installedAppRepository.getByAppCodeAndDomainId(
      appCodeId,
      domainId,
    )
    if (!app) throw clicksignError('clicksign.settings.app_not_found')

    const [settings, premium] = await Promise.all([
      this.settings.findByAppId(app.id),
      this.premiumAccess(app),
    ])
    // Assinante não tem limite: a tela só mostra o contador no plano gratuito.
    const usage = premium
      ? null
      : await this.quota.usage(app.id).catch((error: unknown) => {
          apiLogger.warn(
            { app: 'clicksign', err: safeErrorMessage(error) },
            'Contador de documentos indisponível na tela de configurações',
          )
          return null
        })
    return this.ok({ settings: settings ?? EMPTY, premium, usage })
  }
}
