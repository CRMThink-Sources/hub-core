import type { Request } from 'express'
import { PrismaInstalledAppRepository } from '@/shared/infra/persistence/repositories/prisma-installed-app.repository'
import { genesysError } from '../errors/catalog'
import { PrismaGenesysOrgConfigRepository } from '../infra/persistence/repositories/prisma-genesys-org-config.repository'
import {
  PrismaIdentityIndexRepository,
  PrismaIdentitySourceRepository,
} from '../infra/persistence/repositories/prisma-identity.repository'
import { PrismaWhatsappDispatchRepository } from '../infra/persistence/repositories/prisma-whatsapp-dispatch.repository'

const installedApps = new PrismaInstalledAppRepository()

export const orgConfigRepository = new PrismaGenesysOrgConfigRepository()
export const identitySourceRepository = new PrismaIdentitySourceRepository()
export const identityIndexRepository = new PrismaIdentityIndexRepository()
export const whatsappDispatchRepository = new PrismaWhatsappDispatchRepository()

/** `req.appId` é o appCode; a instalação é o par appCode + domínio. */
export async function resolveAppId(req: Request): Promise<string> {
  const { appId: appCodeId, domainId } = req

  if (!appCodeId || !domainId) {
    throw genesysError('genesys.app.context_missing')
  }

  const app = await installedApps.getByAppCodeAndDomainId(appCodeId, domainId)

  if (!app) throw genesysError('genesys.app.context_missing')

  return app.id
}
