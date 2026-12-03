import { PrismaInstalledAppRepository } from '@/shared/infra/persistence/repositories/prisma-installed-app.repository'
import { platformPremiumAccess } from '@/shared/platform/make-platform-billing'
import { apiLogger } from '@/shared/infra/logger'
import type { PremiumAccessByAppId } from '../application/premium-features'

/**
 * Instalação não encontrada ou erro na consulta liberam, como o `null` do platform:
 * falha nossa não corta o cliente nem trava o scheduler dos outros portais.
 */
export const makePremiumAccessByAppId = (): PremiumAccessByAppId => {
  const installedApps = new PrismaInstalledAppRepository()
  return async appId => {
    try {
      const app = await installedApps.getById(appId)
      return app ? await platformPremiumAccess(app) : true
    } catch (error) {
      apiLogger.warn(
        { app: 'importsheet', appId, err: error },
        'Consulta do plano Premium falhou: acesso liberado',
      )
      return true
    }
  }
}
