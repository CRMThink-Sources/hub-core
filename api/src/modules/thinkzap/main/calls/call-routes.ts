import { Router } from 'express'
import { env } from '@/config/env'
import { CallAgentAccess } from '@/modules/thinkzap/application/calls/call-agent-access'
import {
  bitrixIdentityReader,
  prismaCallInstallationReader,
} from '@/modules/thinkzap/infra/calls/call-identity.readers'
import { makeLineDeps } from '@/modules/thinkzap/main/line/make-line-deps'
import {
  CreateCallTokenController,
  ListCallLinesController,
} from '@/modules/thinkzap/presentation/controllers/calls/call-controllers'
import { adaptControllerFactory } from '@/shared/main/adapt-controller'

function makeAccess() {
  const { getAplicationContext, zApiClient } = makeLineDeps()

  return {
    zApiClient,
    access: new CallAgentAccess(
      prismaCallInstallationReader,
      bitrixIdentityReader,
      getAplicationContext,
      env.appCodes.thinkzap,
      env.thinkzapCallsEnabled,
    ),
  }
}

/**
 * Fora do `/api/thinkzap`: quem chama é a página de fundo, que se identifica com o
 * access token do Bitrix em vez do JWT do app (ver `CallAgentAccess`).
 */
export const thinkzapCallRoutes: Router = Router()

thinkzapCallRoutes.post(
  '/lines',
  adaptControllerFactory(
    () => new ListCallLinesController(makeAccess().access),
  ),
)

thinkzapCallRoutes.post(
  '/lines/:itemId/token',
  adaptControllerFactory(() => {
    const { access, zApiClient } = makeAccess()
    return new CreateCallTokenController(access, zApiClient)
  }),
)
