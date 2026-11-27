import express, { type Request, type Response, Router } from 'express'
import { z } from 'zod'
import { logger } from '@/shared/infra/logger'
import {
  PLATFORM_SIGNATURE_HEADER,
  verifyPlatformSignature,
} from './platform-signature'
import type { PlatformInstallResult } from './install-platform-installation'
import type { PlatformEventResult } from './handle-platform-event'
import type { PlatformEvent, PlatformInstallerPayload } from './platform.types'

export type PlatformWebhookApp = {
  appCode: string
  webhookSecrets: string[]
  install(payload: PlatformInstallerPayload): Promise<PlatformInstallResult>
  handleEvent(event: PlatformEvent): Promise<PlatformEventResult>
}

/** `null` = slug desconhecido ou app sem configuração do platform. */
export type ResolvePlatformWebhookApp = (
  slug: string,
) => PlatformWebhookApp | null

const installerSchema = z.object({
  installationId: z.number().int().positive(),
  memberId: z.string().min(1),
  domain: z.string().min(1),
  appCode: z.string().min(1),
  isReinstall: z.boolean().optional().default(false),
})

const eventSchema = z.object({
  eventId: z.string().min(1),
  type: z.string().min(1),
  appCode: z.string().min(1),
  installationId: z.number().int().positive(),
  memberId: z.string().optional().default(''),
  occurredAt: z.string().optional().default(''),
  subscription: z.unknown().optional().default(null),
  data: z.record(z.string(), z.unknown()).optional().default({}),
})

function fail(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ error: { code, message } })
}

/**
 * Lê o app, confere a assinatura sobre o corpo cru e valida o JSON. Devolve
 * `null` depois de já ter respondido o erro.
 */
function authenticate<T>(
  req: Request,
  res: Response,
  resolveApp: ResolvePlatformWebhookApp,
  schema: z.ZodType<T>,
): { app: PlatformWebhookApp; body: T } | null {
  const app = resolveApp(String(req.params.app))
  if (!app) {
    fail(res, 404, 'unknown_app', 'App não integrado ao platform.')
    return null
  }

  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
  const signature = verifyPlatformSignature({
    header: req.header(PLATFORM_SIGNATURE_HEADER),
    rawBody,
    secrets: app.webhookSecrets,
  })
  if (!signature.ok) {
    logger.warn(
      { appCode: app.appCode, path: req.path, reason: signature.reason },
      'platform webhook: assinatura recusada',
    )
    fail(res, 401, 'invalid_signature', 'Assinatura do platform inválida.')
    return null
  }

  let json: unknown
  try {
    json = JSON.parse(rawBody.toString('utf8'))
  } catch {
    fail(res, 400, 'invalid_json', 'Corpo não é JSON.')
    return null
  }
  const parsed = schema.safeParse(json)
  if (!parsed.success) {
    fail(res, 400, 'invalid_payload', 'Corpo fora do contrato do platform.')
    return null
  }
  return { app, body: parsed.data }
}

/**
 * Rotas que o platform chama: `POST /installer/:app` e `POST /events/:app`.
 * Montar ANTES do `express.json()`: o HMAC é sobre os bytes crus.
 */
export function makePlatformWebhooksRouter(
  resolveApp: ResolvePlatformWebhookApp,
): Router {
  const router = Router()
  router.use(express.raw({ type: '*/*', limit: '1mb' }))

  router.post('/installer/:app', async (req, res) => {
    const auth = authenticate(req, res, resolveApp, installerSchema)
    if (!auth) return

    const result = await auth.app.install(auth.body)
    if (result.ok) {
      res.status(204).end()
      return
    }
    fail(res, result.httpStatus, result.code, result.message)
  })

  router.post('/events/:app', async (req, res) => {
    const auth = authenticate(req, res, resolveApp, eventSchema)
    if (!auth) return

    try {
      const result = await auth.app.handleEvent(auth.body as PlatformEvent)
      res.status(200).json({ result })
    } catch (error) {
      logger.error(
        {
          appCode: auth.app.appCode,
          eventId: auth.body.eventId,
          type: auth.body.type,
          err:
            error instanceof Error
              ? { type: error.name, message: error.message }
              : String(error),
        },
        'platform event: falha ao processar, o platform vai reenviar',
      )
      fail(res, 503, 'event_failed', 'Falha ao processar o evento.')
    }
  })

  return router
}
