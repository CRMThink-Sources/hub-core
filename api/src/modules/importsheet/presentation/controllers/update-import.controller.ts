import { Request } from 'express'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import { GetInstalledAppRepository } from '@/shared/domain/repositories/instaled-app/get-installed-app.repository'
import { UpdateImportService } from '../../application/update-import.service'
import {
  importPayloadSchema,
  importPayloadIssue,
} from './import-payload.schema'
import { importsheetError, logImportsheetError } from '../../errors/catalog'
import type { PremiumAccess } from '@/shared/platform/premium-access'
import { premiumImportFeatures } from '../../application/premium-features'
import { apiLogger } from '@/shared/infra/logger'

export class UpdateImportController extends Controller {
  constructor(
    private readonly installedAppRepository: GetInstalledAppRepository,
    private readonly updateImport: UpdateImportService,
    private readonly premiumAccess: PremiumAccess,
  ) {
    super()
  }

  async perform(req: Request): Promise<httpResponse> {
    const appId = req.appId as string
    const domainId = req.domainId as string

    const id = Number(req.params.id)
    if (!Number.isInteger(id)) return this.badRequest(new Error('Invalid id'))

    const parsed = importPayloadSchema.safeParse(req.body)
    if (!parsed.success) {
      const { errorCode, message } = importPayloadIssue(parsed.error)
      if (errorCode) logImportsheetError(apiLogger, errorCode, { appId })
      return this.badRequest(new Error(message))
    }

    const app = await this.installedAppRepository.getByAppCodeAndDomainId(
      appId,
      domainId,
    )
    if (!app) return this.notFound(new Error('App not found'))

    const { title, startRow, schedule, config } = parsed.data

    if (
      premiumImportFeatures({ scheduled: schedule.mode !== 'manual', config })
        .length > 0 &&
      !(await this.premiumAccess(app))
    ) {
      throw importsheetError('importsheet.premium.required')
    }

    const updated = await this.updateImport.execute({
      id,
      appId: app.id,
      title,
      startRow,
      schedule,
      config,
    })
    if (!updated) return this.notFound(new Error('Import not found'))

    apiLogger.info(
      { app: 'importsheet', appId: app.id, importId: updated.id },
      'Importação atualizada',
    )

    return this.ok({
      import: {
        id: updated.id,
        title: updated.title,
        updatedAt: updated.updatedAt,
      },
    })
  }
}
