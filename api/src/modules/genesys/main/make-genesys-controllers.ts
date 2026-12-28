import type { Request } from 'express'
import type { Controller } from '@/shared/presentation/controller'
import { makeBitrixClient } from '@/shared/main/make-bitrix-client'
import { BitrixRestClient } from '@/shared/infra/clients/bitrix-rest.client'
import { normalizeBitrixDomain } from '@/shared/infra/clients/normalize-bitrix-domain'
import { PrismaDomainRepository } from '@/shared/infra/persistence/repositories/prisma-domain.repository'
import { GetSetupStatusController } from '../presentation/controllers/get-setup-status.controller'
import {
  GetOrgConfigController,
  SaveOrgConfigController,
} from '../presentation/controllers/org-config.controller'
import { GetWidgetConfigController } from '../presentation/controllers/widget-config.controller'
import { RegisterCallActivityController } from '../presentation/controllers/call-activity.controller'
import { GetCallRecordingController } from '../presentation/controllers/call-recording.controller'
import { enqueueCallEnrichment } from '../infra/queue/genesys-call-enrichment.queue'
import { withCallActivityLock } from '../infra/locks/call-activity-lock'
import {
  enqueueIdentityReindex,
  getIdentityReindexState,
} from '../infra/queue/genesys-identity-reindex.queue'
import {
  GetIdentitySetupController,
  ReindexIdentitiesController,
  ResolveIdentityController,
  SaveIdentitySourcesController,
} from '../presentation/controllers/identity.controller'
import {
  ListWhatsappIntegrationsController,
  ListWhatsappTemplatesController,
  SendWhatsappTemplateController,
} from '../presentation/controllers/whatsapp.controller'
import { enqueueWhatsappStatus } from '../infra/queue/genesys-whatsapp-status.queue'
import {
  identityIndexRepository,
  identitySourceRepository,
  orgConfigRepository,
  whatsappDispatchRepository,
} from './make-genesys-deps'

const domainRepository = new PrismaDomainRepository()

/** Token do usuário, não o da instalação: é ele que carrega as permissões de CRM. */
async function makeUserBitrix(req: Request): Promise<BitrixRestClient | null> {
  const token = req.header('x-bitrix-access-token')
  if (!token || !req.domainId) return null

  const domain = await domainRepository.getDomainById(req.domainId)
  return domain
    ? new BitrixRestClient(normalizeBitrixDomain(domain.name), token)
    : null
}

export const makeGetSetupStatusController = async (
  req: Request,
): Promise<Controller> =>
  new GetSetupStatusController(await makeBitrixClient(req), orgConfigRepository)

export const makeGetOrgConfigController = (_req: Request): Controller =>
  new GetOrgConfigController(orgConfigRepository)

export const makeGetWidgetConfigController = (_req: Request): Controller =>
  new GetWidgetConfigController(orgConfigRepository)

export const makeRegisterCallActivityController = async (
  req: Request,
): Promise<Controller> =>
  new RegisterCallActivityController(
    await makeBitrixClient(req),
    enqueueCallEnrichment,
    withCallActivityLock,
    orgConfigRepository,
    await makeUserBitrix(req),
  )

export const makeGetCallRecordingController = async (
  req: Request,
): Promise<Controller> =>
  new GetCallRecordingController(orgConfigRepository, await makeUserBitrix(req))

export const makeSaveOrgConfigController = (_req: Request): Controller =>
  new SaveOrgConfigController(orgConfigRepository)

export const makeGetIdentitySetupController = async (
  req: Request,
): Promise<Controller> =>
  new GetIdentitySetupController(
    await makeBitrixClient(req),
    identitySourceRepository,
    identityIndexRepository,
    getIdentityReindexState,
  )

export const makeSaveIdentitySourcesController = (_req: Request): Controller =>
  new SaveIdentitySourcesController(
    identitySourceRepository,
    enqueueIdentityReindex,
  )

export const makeReindexIdentitiesController = (_req: Request): Controller =>
  new ReindexIdentitiesController(
    identitySourceRepository,
    enqueueIdentityReindex,
  )

export const makeResolveIdentityController = (_req: Request): Controller =>
  new ResolveIdentityController(identityIndexRepository)

export const makeListWhatsappTemplatesController = (
  _req: Request,
): Controller => new ListWhatsappTemplatesController(orgConfigRepository)

export const makeSendWhatsappTemplateController = async (
  req: Request,
): Promise<Controller> =>
  new SendWhatsappTemplateController(
    await makeBitrixClient(req),
    orgConfigRepository,
    whatsappDispatchRepository,
    identityIndexRepository,
    enqueueWhatsappStatus,
    await makeUserBitrix(req),
  )

export const makeListWhatsappIntegrationsController = (
  _req: Request,
): Controller => new ListWhatsappIntegrationsController(orgConfigRepository)
