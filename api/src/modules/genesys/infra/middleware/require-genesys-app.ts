import { NextFunction, Request, Response } from 'express'
import { GENESYS_APP_CODE_ID } from '../../genesys.constants'

export function requireGenesysApp(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.appId || !req.domainId) {
    res.status(400).json({ result: { error: 'Missing app context' } })
    return
  }
  if (req.appId !== GENESYS_APP_CODE_ID) {
    res.status(400).json({ result: { error: 'Not a Genesys app' } })
    return
  }
  next()
}
