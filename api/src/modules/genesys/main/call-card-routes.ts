import { Router } from 'express'
import { prismaCallInstallationReader } from '@/modules/thinkzap/infra/calls/call-identity.readers'
import { BitrixRestClient } from '@/shared/infra/clients/bitrix-rest.client'
import { adaptControllerFactory } from '@/shared/main/adapt-controller'
import { apiLogger } from '@/shared/infra/logger'
import { GENESYS_APP_CODE_ID } from '../genesys.constants'
import { showCallCard, type CallCardDeps } from '../application/show-call-card'
import { GenesysExternalCallStartController } from '../presentation/controllers/external-call-start.controller'

const deps: CallCardDeps = {
  findInstallation: domain =>
    prismaCallInstallationReader.find(domain, GENESYS_APP_CODE_ID),

  async currentUserId(domain, accessToken) {
    try {
      const user = (await new BitrixRestClient(domain, accessToken).callMethod(
        'user.current',
        {},
      )) as { ID?: string | number } | null
      return user?.ID != null ? String(user.ID) : null
    } catch (error) {
      apiLogger.warn(
        {
          app: 'genesys',
          domain,
          reason: error instanceof Error ? error.message : String(error),
        },
        'Bitrix não confirmou o usuário do clique no telefone',
      )
      return null
    }
  },

  async showCallCard(domain, accessToken, callId, userId) {
    await new BitrixRestClient(domain, accessToken).callMethod(
      'telephony.externalCall.show',
      { CALL_ID: callId, USER_ID: userId },
    )
  },
}

/** Fora do `/api/genesys`: quem chama é o Bitrix (evento), sem o JWT do iframe. */
export const genesysCallCardRoutes: Router = Router()

genesysCallCardRoutes.post(
  '/events/external-call-start',
  adaptControllerFactory(
    () =>
      new GenesysExternalCallStartController(click =>
        showCallCard(deps, click),
      ),
  ),
)
