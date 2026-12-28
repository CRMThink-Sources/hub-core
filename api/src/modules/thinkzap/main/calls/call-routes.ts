import { Router } from 'express'
import { isCallsAllowed } from '@/modules/thinkzap/application/helpers/calls-portals'
import { CallAgentAccess } from '@/modules/thinkzap/application/calls/call-agent-access'
import {
  bitrixIdentityReader,
  prismaCallInstallationReader,
} from '@/modules/thinkzap/infra/calls/call-identity.readers'
import { CallTelephony } from '@/modules/thinkzap/application/calls/call-telephony'
import { StartOutboundCall } from '@/modules/thinkzap/application/calls/start-outbound-call'
import { socketCallPublisher } from '@/modules/thinkzap/infra/calls/call-socket'
import { WorkerErrorController } from '@/modules/thinkzap/presentation/controllers/calls/worker-error.controller'
import { ExternalCallStartController } from '@/modules/thinkzap/presentation/controllers/calls/external-call-start.controller'
import { BitrixTelephonyGateway } from '@/modules/thinkzap/infra/calls/bitrix-telephony.gateway'
import { PrismaCallRepository } from '@/modules/thinkzap/infra/persistence/repositories/prisma-call.repository'
import { BitrixRestClient } from '@/shared/infra/clients/bitrix-rest.client'
import { makeLineDeps } from '@/modules/thinkzap/main/line/make-line-deps'
import {
  ActiveCallController,
  CreateCallTokenController,
  EndCallController,
  IncomingCallController,
  ListCallLinesController,
  OutgoingCallController,
} from '@/modules/thinkzap/presentation/controllers/calls/call-controllers'
import { thinkzapAppCodeId } from '@/shared/app-catalog/app-catalog'
import { adaptControllerFactory } from '@/shared/main/adapt-controller'

function makeAccess() {
  const { getAplicationContext, zApiClient } = makeLineDeps()

  return {
    zApiClient,
    access: new CallAgentAccess(
      prismaCallInstallationReader,
      bitrixIdentityReader,
      getAplicationContext,
      thinkzapAppCodeId(),
      domain => isCallsAllowed(domain),
    ),
  }
}

/** Identidade para o canal em tempo real, a mesma das rotas. */
export const authenticateCallAgent: CallAgentAccess['authenticate'] =
  credentials => makeAccess().access.authenticate(credentials)

function eventController<T>(
  Controller: new (
    access: CallAgentAccess,
    telephonyFor: (accessToken: string, domain: string) => CallTelephony,
  ) => T,
): () => T {
  return () => {
    const { access } = makeAccess()
    return new Controller(
      access,
      (accessToken, domain) =>
        new CallTelephony(
          access,
          new PrismaCallRepository(),
          new BitrixTelephonyGateway(new BitrixRestClient(domain, accessToken)),
        ),
    )
  }
}

/**
 * Fora do `/api/thinkzap`: quem chama é a página de fundo, que se identifica com o
 * access token do Bitrix em vez do JWT do app (ver `CallAgentAccess`).
 */
export const thinkzapCallRoutes: Router = Router()

thinkzapCallRoutes.post(
  '/events/worker-error',
  adaptControllerFactory(() => new WorkerErrorController()),
)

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

thinkzapCallRoutes.post(
  '/calls/incoming',
  adaptControllerFactory(eventController(IncomingCallController)),
)

thinkzapCallRoutes.post(
  '/calls/outgoing',
  adaptControllerFactory(eventController(OutgoingCallController)),
)

thinkzapCallRoutes.post(
  '/calls/:callId/active',
  adaptControllerFactory(eventController(ActiveCallController)),
)

thinkzapCallRoutes.post(
  '/calls/:callId/end',
  adaptControllerFactory(eventController(EndCallController)),
)

thinkzapCallRoutes.post(
  '/events/external-call-start',
  adaptControllerFactory(() => {
    const { access } = makeAccess()
    return new ExternalCallStartController(
      new StartOutboundCall(
        access,
        new PrismaCallRepository(),
        socketCallPublisher,
      ),
    )
  }),
)
