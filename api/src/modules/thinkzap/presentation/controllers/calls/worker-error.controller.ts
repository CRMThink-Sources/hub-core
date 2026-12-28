import { Request } from 'express'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import { apiLogger } from '@/shared/infra/logger'
import { logThinkzapError } from '@/modules/thinkzap/errors/catalog'

/**
 * `POST /api/thinkzap-calls/events/worker-error`
 *
 * O `errorHandlerUrl` da página de fundo: o Bitrix avisa aqui que ela está lenta
 * ou fora, antes de remover o registro. O corpo não é documentado e pode trazer
 * credencial, então `auth` fica fora do log.
 */
export class WorkerErrorController extends Controller {
  perform(req: Request): Promise<httpResponse> {
    const { auth, ...report } = (req.body ?? {}) as {
      auth?: { domain?: string }
    } & Record<string, unknown>

    logThinkzapError(
      apiLogger,
      'thinkzap.call.worker_unhealthy',
      { app: 'thinkzap', domain: auth?.domain, report },
      { msg: 'Bitrix relatou erro na página de fundo das ligações' },
    )

    return Promise.resolve(this.ok({ received: true }))
  }
}
