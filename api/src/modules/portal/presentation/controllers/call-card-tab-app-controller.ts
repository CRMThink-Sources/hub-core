import { Request, Response } from 'express'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import {
  DomainCredentialMissingError,
  PortalAppNotFoundError,
  PortalDomainNotFoundError,
  ThinkzapNotInstalledError,
} from '../../domain/errors/portal-domain.errors'

/** Serve ao registro e à remoção: muda só a ação, os erros são os mesmos. */
export class CallCardTabAppController extends Controller {
  constructor(private readonly action: (appId: string) => Promise<unknown>) {
    super()
  }

  async perform(req: Request, _res: Response): Promise<httpResponse> {
    const appId = req.params.appId

    if (!appId || typeof appId !== 'string') {
      return this.badRequest(new Error('Invalid app id'))
    }

    try {
      return this.ok(await this.action(appId))
    } catch (error) {
      if (
        error instanceof PortalAppNotFoundError ||
        error instanceof PortalDomainNotFoundError
      ) {
        return this.notFound(error)
      }
      if (
        error instanceof ThinkzapNotInstalledError ||
        error instanceof DomainCredentialMissingError
      ) {
        return { status: 422, result: { error: error.message } }
      }
      throw error
    }
  }
}
