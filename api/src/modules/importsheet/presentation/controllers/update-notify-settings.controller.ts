import { Request } from 'express'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import { GetInstalledAppRepository } from '@/shared/domain/repositories/instaled-app/get-installed-app.repository'
import { BitrixError } from '@/shared/infra/clients/errors/bitrix-client.error'
import { importsheetError, logImportsheetError } from '../../errors/catalog'
import type { PremiumAccess } from '@/shared/platform/premium-access'
import { BitrixAppOptionService } from '@/shared/application/bitrix-app-option.service'
import { BitrixClient } from '@/shared/infra/clients/bitrix.client'
import { NotifySettingsService } from '../../application/notify-settings.service'
import { apiLogger } from '@/shared/infra/logger'

// Number(null), Number('') e Number(true) viram 0/1: só aceita número ou texto numérico.
function isUserId(value: unknown): boolean {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^\d+$/.test(value)
        ? Number(value)
        : NaN
  return Number.isSafeInteger(n) && n > 0
}

export class UpdateNotifySettingsController extends Controller {
  constructor(
    private readonly installedAppRepository: GetInstalledAppRepository,
    private readonly bitrix: BitrixClient,
    private readonly premiumAccess: PremiumAccess,
  ) {
    super()
  }

  async perform(req: Request): Promise<httpResponse> {
    const appCodeId = req.appId as string
    const domainId = req.domainId as string

    const raw = (req.body as { userIds?: unknown })?.userIds
    if (!Array.isArray(raw) || !raw.every(isUserId)) {
      return this.badRequest(new Error('userIds deve ser um array de inteiros'))
    }

    const app = await this.installedAppRepository.getByAppCodeAndDomainId(
      appCodeId,
      domainId,
    )
    if (!app) return this.notFound(new Error('App not found'))

    // Limpar a lista é sempre permitido: é o caminho de quem saiu do Premium.
    if (raw.length > 0 && !(await this.premiumAccess(app))) {
      throw importsheetError('importsheet.premium.required')
    }

    try {
      const service = new NotifySettingsService(
        new BitrixAppOptionService(this.bitrix),
        app.id,
      )
      const userIds = await service.set(raw.map(Number))
      apiLogger.info(
        { app: 'importsheet', appId: app.id, usuarios: userIds.length },
        'Configurações de notificação salvas',
      )
      return this.ok({ userIds })
    } catch (error) {
      if (error instanceof BitrixError) {
        logImportsheetError(apiLogger, 'importsheet.settings.bitrix_error', {
          app: 'importsheet',
          err: error,
        })
        return this.badRequest(error)
      }
      throw error
    }
  }
}
