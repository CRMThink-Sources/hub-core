import type { Request, Response } from 'express'
import { z } from 'zod'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { discoverIdentitySources } from '../../application/discover-identity-sources'
import { resolveIdentity } from '../../application/resolve-identity'
import type {
  IdentityIndexRepository,
  IdentitySourceRepository,
} from '../../domain/repositories/identity.repository'
import { resolveAppId } from '../../main/make-genesys-deps'
import type {
  GenesysIdentityReindexJob,
  ReindexState,
} from '../../infra/queue/genesys-identity-reindex.queue'

type EnqueueReindex = (job: GenesysIdentityReindexJob) => Promise<void>

const sourcesSchema = z.object({
  sources: z
    .array(
      z.object({
        kind: z.enum(['REQUISITE', 'USERFIELD']),
        presetId: z.number().int().nullable(),
        fieldCode: z.string().min(1),
        entityTypeId: z.number().int().nullable(),
      }),
    )
    .max(20),
})

export class GetIdentitySetupController extends Controller {
  constructor(
    private readonly bitrix: BitrixMethodCaller,
    private readonly sources: IdentitySourceRepository,
    private readonly index: IdentityIndexRepository,
    private readonly reindexState: (appId: string) => Promise<ReindexState>,
  ) {
    super()
  }

  async perform(req: Request, _res: Response): Promise<httpResponse> {
    const appId = await resolveAppId(req)

    return this.ok({
      selected: await this.sources.listByAppId(appId),
      candidates: await discoverIdentitySources(this.bitrix),
      indexedCount: await this.index.countByAppId(appId),
      reindex: await this.reindexState(appId),
    })
  }
}

/** Reindexa junto: documento de fonte removida só sai do índice numa varredura. */
export class SaveIdentitySourcesController extends Controller {
  constructor(
    private readonly sources: IdentitySourceRepository,
    private readonly enqueueReindex: EnqueueReindex,
  ) {
    super()
  }

  async perform(req: Request, _res: Response): Promise<httpResponse> {
    const appId = await resolveAppId(req)
    const { sources } = sourcesSchema.parse(req.body)
    const selected = await this.sources.replaceAll(appId, sources)
    await this.enqueueReindex({ appId })

    return this.ok({ selected, reindex: 'queued' })
  }
}

/** A varredura leva minutos num portal grande: vai para o worker. */
export class ReindexIdentitiesController extends Controller {
  constructor(
    private readonly sources: IdentitySourceRepository,
    private readonly enqueueReindex: EnqueueReindex,
  ) {
    super()
  }

  async perform(req: Request, _res: Response): Promise<httpResponse> {
    const appId = await resolveAppId(req)
    const sources = await this.sources.listByAppId(appId)

    if (sources.length === 0) {
      return this.badRequest(
        new Error('Nenhuma fonte de documento configurada'),
      )
    }

    await this.enqueueReindex({ appId })

    return this.ok({ reindex: 'queued' })
  }
}

/**
 * Para o admin testar o resolver antes do Data Action existir. Só admin:
 * devolve card e nome por documento sem passar pelas permissões de CRM.
 */
export class ResolveIdentityController extends Controller {
  constructor(private readonly index: IdentityIndexRepository) {
    super()
  }

  async perform(req: Request, _res: Response): Promise<httpResponse> {
    const appId = await resolveAppId(req)
    const document = z.string().min(1).parse(req.query.document)

    return this.ok(await resolveIdentity(this.index, appId, document))
  }
}
