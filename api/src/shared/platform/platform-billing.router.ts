import { type Request, type Response, Router } from 'express'
import { z } from 'zod'
import { logger } from '@/shared/infra/logger'
import { PlatformError } from './platform.error'
import type { PlatformApps } from './platform-apps'
import { requirePlatformSession } from './platform-session.middleware'
import type { PlatformSubscriptionReader } from './platform-subscription-status'
import type { PlatformSessionClaims } from './platform.types'

export type PlatformBillingDeps = {
  appCode: string
  apps: PlatformApps
  subscriptions: Pick<PlatformSubscriptionReader, 'fresh'>
  stripePublishableKey: string
}

const checkoutSchema = z.object({ planId: z.number().int().positive() })

function fail(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ error: { code, message } })
}

/**
 * 4xx do platform (exceto 401) é do pedido e volta com o mesmo status e code,
 * ex.: 409 SUBSCRIPTION_ALREADY_EXISTS. 401 é a apiKey do app, não a sessão do
 * usuário; ele, 5xx e falha de rede viram 502.
 */
function failFromPlatform(
  res: Response,
  appCode: string,
  action: string,
  error: unknown,
) {
  if (
    error instanceof PlatformError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 401
  ) {
    fail(res, error.status, error.code, error.message)
    return
  }
  logger.error(
    {
      appCode,
      action,
      err: error instanceof Error ? error.message : String(error),
      status: error instanceof PlatformError ? error.status : undefined,
      code: error instanceof PlatformError ? error.code : undefined,
    },
    'platform billing: falha no platform',
  )
  fail(res, 502, 'PLATFORM_ERROR', 'Platform indisponível. Tente mais tarde.')
}

function session(req: Request): PlatformSessionClaims {
  // `requirePlatformSession` roda antes de toda rota deste router.
  return req.platformSession as PlatformSessionClaims
}

function requireAdmin(req: Request, res: Response): boolean {
  if (session(req).isAdmin) return true
  fail(
    res,
    403,
    'FORBIDDEN',
    'Apenas administradores do portal podem alterar a assinatura.',
  )
  return false
}

/** `GET /`, `POST /checkout` e `POST /portal` da assinatura de um app. */
export function makePlatformBillingRouter(deps: PlatformBillingDeps): Router {
  const router = Router()
  router.use(requirePlatformSession(deps.appCode, deps.apps))

  router.get('/', async (req, res) => {
    const { installationId, isAdmin } = session(req)
    try {
      const client = deps.apps.client(deps.appCode)
      const [subscription, plans] = await Promise.all([
        deps.subscriptions.fresh(deps.appCode, installationId),
        client.listPlans(),
      ])
      res.json({
        subscription,
        plans,
        publishableKey: deps.stripePublishableKey,
        isAdmin,
      })
    } catch (error) {
      failFromPlatform(res, deps.appCode, 'overview', error)
    }
  })

  router.post('/checkout', async (req, res) => {
    if (!requireAdmin(req, res)) return
    const parsed = checkoutSchema.safeParse(req.body)
    if (!parsed.success) {
      fail(res, 400, 'INVALID_PLAN', 'Informe o planId do plano escolhido.')
      return
    }
    try {
      const checkout = await deps.apps
        .client(deps.appCode)
        .createCheckoutSession(session(req).installationId, parsed.data.planId)
      res.json({ clientSecret: checkout.clientSecret })
    } catch (error) {
      failFromPlatform(res, deps.appCode, 'checkout', error)
    }
  })

  router.post('/portal', async (req, res) => {
    if (!requireAdmin(req, res)) return
    const { installationId, domain } = session(req)
    try {
      const portal = await deps.apps
        .client(deps.appCode)
        .createBillingPortalSession(installationId, `https://${domain}/`)
      res.json({ url: portal.url })
    } catch (error) {
      failFromPlatform(res, deps.appCode, 'portal', error)
    }
  })

  return router
}
