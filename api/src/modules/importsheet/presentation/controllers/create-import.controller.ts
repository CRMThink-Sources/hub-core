import { Request } from 'express'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import { GetInstalledAppRepository } from '@/shared/domain/repositories/instaled-app/get-installed-app.repository'
import { CreateImportService } from '../../application/create-import.service'
import type { ImportSheetImportRepository } from '../../domain/repositories/importsheet-import.repository'
import {
  importPayloadSchema,
  importPayloadIssue,
} from './import-payload.schema'
import { importsheetError, logImportsheetError } from '../../errors/catalog'
import type { PremiumAccess } from '@/shared/platform/premium-access'
import { premiumImportFeatures } from '../../application/premium-features'
import { apiLogger } from '@/shared/infra/logger'
import { withRenewingLock } from '../../infra/redis-lock'

const CREATE_LOCK_TTL_MS = 30_000

export class CreateImportController extends Controller {
  constructor(
    private readonly installedAppRepository: GetInstalledAppRepository,
    private readonly createImport: CreateImportService,
    private readonly premiumAccess: PremiumAccess,
    private readonly imports: Pick<ImportSheetImportRepository, 'count'>,
    private readonly freeImportLimit: number,
  ) {
    super()
  }

  async perform(req: Request): Promise<httpResponse> {
    const appId = req.appId as string
    const domainId = req.domainId as string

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

    let premium: boolean | undefined
    const hasPremium = async (): Promise<boolean> =>
      (premium ??= await this.premiumAccess(app))

    if (
      premiumImportFeatures({ scheduled: schedule.mode !== 'manual', config })
        .length > 0 &&
      !(await hasPremium())
    ) {
      throw importsheetError('importsheet.premium.required')
    }

    // Lock por portal: sem ele, POSTs simultâneos contam o mesmo total e passam do limite.
    let started = false
    const countAndCreate = async () => {
      started = true
      if (
        (await this.imports.count(app.id)) >= this.freeImportLimit &&
        !(await hasPremium())
      ) {
        throw importsheetError('importsheet.premium.import_limit')
      }
      return this.createImport.execute({
        appId: app.id,
        title,
        startRow,
        schedule,
        config,
      })
    }

    let created
    try {
      created = await withRenewingLock(
        `importsheet:create:${app.id}`,
        CREATE_LOCK_TTL_MS,
        countAndCreate,
      )
    } catch (error) {
      if (started) throw error
      // Redis fora: cria sem lock. O pior caso é passar do limite numa corrida,
      // melhor que ninguém (nem Premium) conseguir criar importação.
      apiLogger.warn(
        { app: 'importsheet', appId: app.id, err: error },
        'Lock de criação indisponível: criando sem lock',
      )
      created = await countAndCreate()
    }
    if (!created) {
      return this.conflict(
        new Error('Outra importação está sendo criada — tente novamente'),
      )
    }

    apiLogger.info(
      { app: 'importsheet', appId: app.id, importId: created.id },
      'Importação criada',
    )

    return this.ok({
      import: {
        id: created.id,
        title: created.title,
        createdAt: created.createdAt,
      },
    })
  }
}
