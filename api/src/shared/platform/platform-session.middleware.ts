import type { NextFunction, Request, Response } from 'express'
import { logger } from '@/shared/infra/logger'
import {
  InvalidPlatformSessionError,
  PlatformNotConfiguredError,
} from './platform.error'
import type { PlatformApps } from './platform-apps'

function fail(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ error: { code, message } })
}

/**
 * Exige o JWT de sessão do platform (`Authorization: Bearer <jwt>`) emitido para
 * `appCode`. A instalação e o admin saem só das claims: nada vindo do navegador
 * decide qual instalação é cobrada.
 */
export function requirePlatformSession(appCode: string, apps: PlatformApps) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const header = req.header('authorization') ?? ''
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
    if (!token) {
      fail(res, 401, 'UNAUTHENTICATED', 'Sessão do platform ausente.')
      return
    }

    try {
      req.platformSession = await apps.sessionVerifier(appCode)(token)
    } catch (error) {
      if (error instanceof InvalidPlatformSessionError) {
        logger.info(
          { appCode, reason: error.reason },
          'platform session: token recusado',
        )
        fail(res, 401, 'INVALID_SESSION', 'Sessão inválida ou expirada.')
        return
      }
      if (error instanceof PlatformNotConfiguredError) {
        fail(res, 503, 'PLATFORM_NOT_CONFIGURED', error.message)
        return
      }
      logger.warn(
        {
          appCode,
          err: error instanceof Error ? error.message : String(error),
        },
        'platform session: JWKS indisponível',
      )
      fail(res, 503, 'PLATFORM_UNAVAILABLE', 'Platform indisponível.')
      return
    }
    next()
  }
}
