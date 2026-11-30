import { Request } from 'express'
import { z } from 'zod'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import {
  dateParam,
  intParam,
  textParam,
  toBoundary,
} from '@/modules/thinkzap/presentation/controllers/list-query-params'
import type { ListSends } from '@/modules/thinkzap/application/list-sends'
import { InvalidSendListFilterError } from '@/modules/thinkzap/domain/errors/invalid-send-list-filter.error'
import {
  SEND_HISTORY_MAX_DAYS,
  SEND_LIST_MAX_LIMIT,
  SEND_LIST_MAX_PAGE,
  normalizeSendListFilters,
} from '@/modules/thinkzap/domain/send-list-filters'

const querySchema = z.object({
  from: dateParam.optional(),
  to: dateParam.optional(),
  status: textParam.optional(),
  line: textParam.optional(),
  destination: textParam.optional(),
  senderId: textParam.optional(),
  page: intParam('page', SEND_LIST_MAX_PAGE).optional(),
  limit: intParam('limit', SEND_LIST_MAX_LIMIT).optional(),
})

/**
 * `GET /api/thinkzap/messages/sends` — a lista da aba Envios.
 *
 * A identidade (instalação, app, usuário e se é administrador) vem só do token:
 * nada disso é lido de query ou body, então `senderId`/`domainId` na URL de quem
 * não é administrador não ampliam o que ele vê. Nada é logado aqui: telefone e
 * texto de mensagem não podem ir para log.
 */
export class ListSendsController extends Controller {
  constructor(
    private readonly listSends: Pick<ListSends, 'execute'>,
    private readonly now: () => Date = () => new Date(),
    private readonly historyDays: number = SEND_HISTORY_MAX_DAYS,
  ) {
    super()
  }

  async perform(req: Request): Promise<httpResponse> {
    const parsed = querySchema.safeParse(req.query)
    if (!parsed.success) {
      return this.badRequest(
        new Error(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos.'),
      )
    }
    const { domainId, appId, bitrixUserId } = req
    const isAdmin = req.thinkzapAccess?.canManageAccess === true
    // Sem o usuário do token o escopo do não administrador não existe; recusar é
    // mais seguro que listar sem filtro de remetente.
    if (!domainId || !appId || (!bitrixUserId && !isAdmin)) {
      return this.unauthorized(new Error('Identidade do usuário ausente.'))
    }

    const query = parsed.data
    try {
      const filters = normalizeSendListFilters(
        {
          from: query.from ? toBoundary(query.from, 'start') : null,
          to: query.to ? toBoundary(query.to, 'end') : null,
          status: query.status,
          line: query.line,
          destination: query.destination,
          senderId: query.senderId,
          page: query.page,
          limit: query.limit,
        },
        this.now(),
        this.historyDays,
      )
      const output = await this.listSends.execute({
        filters,
        domainId,
        appCode: appId,
        bitrixUserId: bitrixUserId ?? '',
        isAdmin,
      })
      return this.ok(output)
    } catch (error) {
      if (error instanceof InvalidSendListFilterError) {
        return this.badRequest(error)
      }
      throw error
    }
  }
}
