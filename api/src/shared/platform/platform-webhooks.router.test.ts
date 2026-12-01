import { createHmac } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import express from 'express'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/infra/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import {
  makePlatformWebhooksRouter,
  type PlatformWebhookApp,
} from './platform-webhooks.router'

const SECRET = 'segredo'

function signed(body: string, secret = SECRET) {
  const t = Math.floor(Date.now() / 1000)
  const v1 = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')
  return `t=${t},v1=${v1}`
}

const installerBody = JSON.stringify({
  installationId: 42,
  memberId: 'm1',
  domain: 'cliente.bitrix24.com.br',
  appCode: 'crmthink.importsheet',
  isReinstall: false,
})

const eventBody = JSON.stringify({
  eventId: 'ev-1',
  type: 'subscription.activated',
  appCode: 'crmthink.importsheet',
  installationId: 42,
  memberId: 'm1',
  occurredAt: '2026-11-26T12:00:00Z',
  subscription: null,
  data: {},
})

describe('makePlatformWebhooksRouter', () => {
  let server: Server
  let baseUrl: string
  let app: {
    appCode: string
    webhookSecrets: string[]
    install: ReturnType<typeof vi.fn<PlatformWebhookApp['install']>>
    handleEvent: ReturnType<typeof vi.fn<PlatformWebhookApp['handleEvent']>>
  }

  beforeEach(async () => {
    app = {
      appCode: 'crmthink.importsheet',
      webhookSecrets: [SECRET],
      install: vi.fn<PlatformWebhookApp['install']>(),
      handleEvent: vi.fn<PlatformWebhookApp['handleEvent']>(),
    }
    const http = express()
    // Parser global igual ao do app.ts: não pode consumir o corpo antes do router.
    http.use(
      '/api/platform',
      makePlatformWebhooksRouter(slug => (slug === 'importsheet' ? app : null)),
    )
    http.use(express.json())
    await new Promise<void>(resolve => {
      server = http.listen(0, () => resolve())
    })
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterEach(async () => {
    await new Promise(resolve => server.close(resolve))
  })

  function post(path: string, body: string, signature?: string) {
    return fetch(`${baseUrl}/api/platform${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(signature ? { 'X-Platform-Signature': signature } : {}),
      },
      body,
    })
  }

  it('instalador ok responde 204', async () => {
    app.install.mockResolvedValue({ ok: true })

    const res = await post(
      '/installer/importsheet',
      installerBody,
      signed(installerBody),
    )

    expect(res.status).toBe(204)
    expect(app.install).toHaveBeenCalledWith(
      expect.objectContaining({ installationId: 42, isReinstall: false }),
    )
  })

  it('instalador com falha repassa status e código', async () => {
    app.install.mockResolvedValue({
      ok: false,
      httpStatus: 503,
      code: 'install_failed',
      message: 'falhou',
    })

    const res = await post(
      '/installer/importsheet',
      installerBody,
      signed(installerBody),
    )

    expect(res.status).toBe(503)
    await expect(res.json()).resolves.toEqual({
      error: { code: 'install_failed', message: 'falhou' },
    })
  })

  it('sem assinatura -> 401 e nada é executado', async () => {
    const res = await post('/installer/importsheet', installerBody)

    expect(res.status).toBe(401)
    expect(app.install).not.toHaveBeenCalled()
  })

  it('assinatura com outro segredo -> 401', async () => {
    const res = await post(
      '/events/importsheet',
      eventBody,
      signed(eventBody, 'outro'),
    )

    expect(res.status).toBe(401)
    expect(app.handleEvent).not.toHaveBeenCalled()
  })

  it('app desconhecido -> 404', async () => {
    const res = await post(
      '/installer/thinkzap',
      installerBody,
      signed(installerBody),
    )

    expect(res.status).toBe(404)
  })

  it('corpo fora do contrato -> 400', async () => {
    const body = JSON.stringify({ installationId: 'x' })

    const res = await post('/installer/importsheet', body, signed(body))

    expect(res.status).toBe(400)
  })

  it('evento processado -> 200', async () => {
    app.handleEvent.mockResolvedValue('processed')

    const res = await post('/events/importsheet', eventBody, signed(eventBody))

    expect(res.status).toBe(200)
    expect(app.handleEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: 'ev-1', installationId: 42 }),
    )
  })

  it('evento com falha -> 503 para o platform reenviar', async () => {
    app.handleEvent.mockRejectedValue(new Error('redis fora'))

    const res = await post('/events/importsheet', eventBody, signed(eventBody))

    expect(res.status).toBe(503)
  })
})
