import { Controller } from '@/shared/presentation/controller'
import { deleteCallCardTabForApp } from '../../application/delete-call-card-tab-for-app'
import { registerCallBindingsForApp } from '../../application/register-call-bindings-for-app'
import { CallCardTabAppController } from '../../presentation/controllers/call-card-tab-app-controller'

export const createRegisterCallCardTabAppController = (): Controller =>
  new CallCardTabAppController(registerCallBindingsForApp)

export const createDeleteCallCardTabAppController = (): Controller =>
  new CallCardTabAppController(deleteCallCardTabForApp)
