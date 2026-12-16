import { randomUUID } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { apiLogger } from '@/shared/infra/logger'
import { appErrorLogFields } from '@/shared/infra/log-error'
import { genesysError } from '../../errors/catalog'

/** O token da aba do card vale para qualquer usuário; configuração é só do admin. */
export function requireGenesysAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (req.isBitrixAdmin) {
    next()
    return
  }

  const traceId = randomUUID()
  const error = genesysError('genesys.auth.admin_required')
  apiLogger.warn(
    appErrorLogFields(error, { traceId, bitrixUserId: req.bitrixUserId }),
    error.userCause,
  )
  res
    .status(error.httpStatus)
    .json({ result: { error: error.userCause }, traceId })
}
