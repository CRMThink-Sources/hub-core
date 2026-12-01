import type { ThinkzapAccessResult } from '@/modules/thinkzap/application/check-thinkzap-access'
import type { PlatformSessionClaims } from '@/shared/platform/platform.types'

declare global {
  namespace Express {
    interface Request {
      appId?: string
      domainId?: string
      bitrixUserId?: string
      isBitrixAdmin?: boolean
      bitrixDepartmentIds?: string[]
      thinkzapInstalledAppId?: string
      thinkzapAccess?: ThinkzapAccessResult
      portalUserId?: string
      portalUserRole?: string
      /** Sessão do crmthink-platform (rotas de assinatura). */
      platformSession?: PlatformSessionClaims
    }
  }
}

export {}
