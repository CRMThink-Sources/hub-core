import { Request } from 'express'
import { z } from 'zod'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import type { GetCampaign } from '@/modules/thinkzap/application/get-campaign'
import type { ListCampaignRecipients } from '@/modules/thinkzap/application/list-campaign-recipients'
import type { ListCampaigns } from '@/modules/thinkzap/application/list-campaigns'
import {
  normalizeCampaignListFilters,
  normalizeCampaignRecipientFilters,
} from '@/modules/thinkzap/domain/campaign-list-filters'
import { CampaignNotFoundError } from '@/modules/thinkzap/domain/errors/campaign-not-found.error'
import { InvalidCampaignFilterError } from '@/modules/thinkzap/domain/errors/invalid-campaign-filter.error'
import {
  SEND_HISTORY_MAX_DAYS,
  SEND_LIST_MAX_LIMIT,
  SEND_LIST_MAX_PAGE,
} from '@/modules/thinkzap/domain/send-list-filters'
import {
  dateParam,
  intParam,
  textParam,
  toBoundary,
} from '@/modules/thinkzap/presentation/controllers/list-query-params'

/**
 * As rotas da aba Campanhas: lista, detalhe e destinatários.
 *
 * **Só o administrador.** A rota já passa por `requireThinkzapAdmin`; cada controller
 * repete a checagem porque telefone de contato de campanha não pode depender de a
 * rota ter sido registrada com o middleware certo. A identidade (instalação e app)
 * vem só do token, e nada de query ou body a amplia.
 *
 * **Nada é logado aqui**: o detalhe traz telefone e o log só poderia carregar
 * contagem, filtros e ids.
 */

const ADMIN_REQUIRED = 'thinkzap_admin_required'

/** Id de lote maior que isto não existe: cai no mesmo 404, sem consultar o banco. */
const MAX_ID_LENGTH = 191

const forbidden = (): httpResponse => ({
  status: 403,
  result: { error: ADMIN_REQUIRED },
})

const badRequestFrom = (error: z.ZodError): httpResponse => ({
  status: 400,
  result: { error: error.issues[0]?.message ?? 'Parâmetros inválidos.' },
})

const pageParam = intParam('page', SEND_LIST_MAX_PAGE).optional()
const limitParam = intParam('limit', SEND_LIST_MAX_LIMIT).optional()

const listQuerySchema = z.object({
  from: dateParam.optional(),
  to: dateParam.optional(),
  line: textParam.optional(),
  page: pageParam,
  limit: limitParam,
})

const recipientsQuerySchema = z.object({
  status: textParam.optional(),
  destination: textParam.optional(),
  page: pageParam,
  limit: limitParam,
})

type Identity = { domainId: string; appCode: string }

/** `null` quando a requisição não carrega a instalação do token. */
function identityOf(req: Request): Identity | null {
  const { domainId, appId } = req
  return domainId && appId ? { domainId, appCode: appId } : null
}

const isAdmin = (req: Request): boolean =>
  req.thinkzapAccess?.canManageAccess === true

/** `GET /api/thinkzap/campaigns` — a lista de campanhas. */
export class ListCampaignsController extends Controller {
  constructor(
    private readonly listCampaigns: Pick<ListCampaigns, 'execute'>,
    private readonly now: () => Date = () => new Date(),
    private readonly historyDays: number = SEND_HISTORY_MAX_DAYS,
  ) {
    super()
  }

  async perform(req: Request): Promise<httpResponse> {
    if (!isAdmin(req)) return forbidden()
    const identity = identityOf(req)
    if (!identity) {
      return this.unauthorized(new Error('Identidade do usuário ausente.'))
    }

    const parsed = listQuerySchema.safeParse(req.query)
    if (!parsed.success) return badRequestFrom(parsed.error)
    const query = parsed.data

    try {
      const filters = normalizeCampaignListFilters(
        {
          from: query.from ? toBoundary(query.from, 'start') : null,
          to: query.to ? toBoundary(query.to, 'end') : null,
          line: query.line,
          page: query.page,
          limit: query.limit,
        },
        this.now(),
        this.historyDays,
      )
      return this.ok(await this.listCampaigns.execute({ ...identity, filters }))
    } catch (error) {
      if (error instanceof InvalidCampaignFilterError) {
        return this.badRequest(error)
      }
      throw error
    }
  }
}

/** `GET /api/thinkzap/campaigns/:id` — o detalhe de uma campanha. */
export class GetCampaignController extends Controller {
  constructor(private readonly getCampaign: Pick<GetCampaign, 'execute'>) {
    super()
  }

  async perform(req: Request): Promise<httpResponse> {
    if (!isAdmin(req)) return forbidden()
    const identity = identityOf(req)
    if (!identity) {
      return this.unauthorized(new Error('Identidade do usuário ausente.'))
    }

    const batchId = String(req.params.id ?? '')
    if (!batchId || batchId.length > MAX_ID_LENGTH) {
      return this.notFound(new CampaignNotFoundError())
    }

    try {
      return this.ok(await this.getCampaign.execute({ ...identity, batchId }))
    } catch (error) {
      if (error instanceof CampaignNotFoundError) return this.notFound(error)
      throw error
    }
  }
}

/** `GET /api/thinkzap/campaigns/:id/recipients` — os destinatários de uma campanha. */
export class ListCampaignRecipientsController extends Controller {
  constructor(
    private readonly listRecipients: Pick<ListCampaignRecipients, 'execute'>,
  ) {
    super()
  }

  async perform(req: Request): Promise<httpResponse> {
    if (!isAdmin(req)) return forbidden()
    const identity = identityOf(req)
    if (!identity) {
      return this.unauthorized(new Error('Identidade do usuário ausente.'))
    }

    const batchId = String(req.params.id ?? '')
    if (!batchId || batchId.length > MAX_ID_LENGTH) {
      return this.notFound(new CampaignNotFoundError())
    }

    const parsed = recipientsQuerySchema.safeParse(req.query)
    if (!parsed.success) return badRequestFrom(parsed.error)

    try {
      const filters = normalizeCampaignRecipientFilters(parsed.data)
      return this.ok(
        await this.listRecipients.execute({ ...identity, batchId, filters }),
      )
    } catch (error) {
      if (error instanceof InvalidCampaignFilterError) {
        return this.badRequest(error)
      }
      if (error instanceof CampaignNotFoundError) return this.notFound(error)
      throw error
    }
  }
}
