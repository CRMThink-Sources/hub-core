import { Router } from 'express'
import { adaptControllerFactory } from '@/shared/main/adapt-controller'
import { requireGenesysApp } from './infra/middleware/require-genesys-app'
import { requireGenesysAdmin } from './infra/middleware/require-genesys-admin'
import {
  makeGetCallRecordingController,
  makeGetIdentitySetupController,
  makeGetOrgConfigController,
  makeGetSetupStatusController,
  makeGetWidgetConfigController,
  makeListWhatsappIntegrationsController,
  makeListWhatsappTemplatesController,
  makeRegisterCallActivityController,
  makeReindexIdentitiesController,
  makeResolveIdentityController,
  makeSaveIdentitySourcesController,
  makeSaveOrgConfigController,
  makeSendWhatsappTemplateController,
} from './main/make-genesys-controllers'

/** JWT da sessão do iframe. O webhook do Genesys monta em `app.ts`, sem sessão. */
export const createGenesysRoutes = (): Router => {
  const router = Router()

  router.use(requireGenesysApp)

  router.get(
    '/setup/status',
    requireGenesysAdmin,
    adaptControllerFactory(makeGetSetupStatusController),
  )

  router.get(
    '/config',
    requireGenesysAdmin,
    adaptControllerFactory(makeGetOrgConfigController),
  )
  router.get(
    '/widget/config',
    adaptControllerFactory(makeGetWidgetConfigController),
  )
  router.put(
    '/config',
    requireGenesysAdmin,
    adaptControllerFactory(makeSaveOrgConfigController),
  )
  router.post(
    '/widget/calls',
    adaptControllerFactory(makeRegisterCallActivityController),
  )
  router.get(
    '/widget/calls/:conversationId/recording',
    adaptControllerFactory(makeGetCallRecordingController),
  )

  router.get(
    '/config/whatsapp/integrations',
    requireGenesysAdmin,
    adaptControllerFactory(makeListWhatsappIntegrationsController),
  )
  router.get(
    '/widget/whatsapp/templates',
    adaptControllerFactory(makeListWhatsappTemplatesController),
  )
  router.post(
    '/widget/whatsapp/messages',
    adaptControllerFactory(makeSendWhatsappTemplateController),
  )

  router.get(
    '/identity/setup',
    requireGenesysAdmin,
    adaptControllerFactory(makeGetIdentitySetupController),
  )
  router.put(
    '/identity/sources',
    requireGenesysAdmin,
    adaptControllerFactory(makeSaveIdentitySourcesController),
  )
  router.post(
    '/identity/reindex',
    requireGenesysAdmin,
    adaptControllerFactory(makeReindexIdentitiesController),
  )
  router.get(
    '/identity/resolve',
    requireGenesysAdmin,
    adaptControllerFactory(makeResolveIdentityController),
  )

  return router
}
