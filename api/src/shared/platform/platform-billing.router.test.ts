import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import express from 'express'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/infra/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { PlatformApps } from './platform-apps'
import { makePlatformBillingRouter } from './platform-billing.router'
import type { PlatformSessionVerifier } from './platform-session-verifier'
import type { PlatformSubscriptionReader } from './platform-subscription-status'
import {
  InvalidPlatformSessionError,
  PlatformError,
  PlatformRequestError,
} from './platform.error'
import type {
  PlatformPlan,
  PlatformSessionClaims,
  PlatformSubscription,
} from './platform.types'

const APP = 'crmthink.importsheet'

const claims = (isAdmin = true): PlatformSessionClaims => ({
  sub: '15',
  aud: APP,
  iss: 'https://platform.test',
  exp: 0,
  installationId: 42,
  memberId: 'm1',
  domain: 'cliente.bitrix24.com.br',
  isAdmin,
  name: 'Fulano',
  departmentIds: [],
})

const plan: PlatformPlan = {
  id: 3,
  productId: 1,
  productName: 'ImportSheet',
  name: 'Mensal',
  amount: 9900,
  interval: 'monthly',
  type: 'subscription',
  trial: false,
}

describe('makePlatformBillingRouter', () => {
  let server: Server
  let baseUrl: string
  let apps: PlatformApps
  let verify: ReturnType<typeof vi.fn<PlatformSessionVerifier>>
  let fresh: ReturnType<typeof vi.fn<PlatformSubscriptionReader['fresh']>>

  beforeEach(async () => {
    apps = new PlatformApps({
      url: 'https://platform.test',
      jwtIssuer: '',
      managedApps: [],
      apps: [{ appCode: APP, apiKey: 'k', webhookSecrets: [] }],
    })
    verify = vi.fn<PlatformSessionVerifier>().mockResolvedValue(claims())
    vi.spyOn(apps, 'sessionVerifier').mockReturnValue(verify)
    fresh = vi.fn<PlatformSubscriptionReader['fresh']>().mockResolvedValue(null)

    const http = express()
    http.use(express.json())
    http.use(
      '/billing',
      makePlatformBillingRouter({
        appCode: APP,
        apps,
        subscriptions: { fresh },
        stripePublishableKey: 'pk_test_1',
      }),
    )
    await new Promise<void>(resolve => {
      server = http.listen(0, () => resolve())
    })
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterEach(async () => {
    await new Promise(resolve => server.close(resolve))
  })

  function call(method: string, path: string, body?: unknown, token = 'jwt') {
    return fetch(`${baseUrl}/billing${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  }

  describe('sessão', () => {
    it('sem token -> 401 UNAUTHENTICATED', async () => {
      const res = await call('GET', '/', undefined, '')

      expect(res.status).toBe(401)
      await expect(res.json()).resolves.toMatchObject({
        error: { code: 'UNAUTHENTICATED' },
      })
    })

    it('token inválido -> 401 INVALID_SESSION', async () => {
      verify.mockRejectedValue(new InvalidPlatformSessionError('exp'))

      const res = await call('GET', '/')

      expect(res.status).toBe(401)
      await expect(res.json()).resolves.toMatchObject({
        error: { code: 'INVALID_SESSION' },
      })
    })

    it('JWKS fora do ar -> 503 PLATFORM_UNAVAILABLE', async () => {
      verify.mockRejectedValue(new PlatformRequestError('network', 'x'))

      const res = await call('GET', '/')

      expect(res.status).toBe(503)
    })
  })

  it('GET / devolve assinatura, planos, publishable key e admin', async () => {
    const subscription = { status: 'active' } as PlatformSubscription
    fresh.mockResolvedValue(subscription)
    vi.spyOn(apps.client(APP), 'listPlans').mockResolvedValue([plan])

    const res = await call('GET', '/')

    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({
      subscription,
      plans: [plan],
      publishableKey: 'pk_test_1',
      isAdmin: true,
    })
    expect(fresh).toHaveBeenCalledWith(APP, 42)
  })

  it('checkout usa o installationId da sessão, nunca do corpo', async () => {
    const checkout = vi
      .spyOn(apps.client(APP), 'createCheckoutSession')
      .mockResolvedValue({ clientSecret: 'cs_1', sessionId: 's' })

    const res = await call('POST', '/checkout', {
      planId: 3,
      installationId: 999,
    })

    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ clientSecret: 'cs_1' })
    expect(checkout).toHaveBeenCalledWith(42, 3)
  })

  it('checkout de não admin -> 403', async () => {
    verify.mockResolvedValue(claims(false))
    const checkout = vi.spyOn(apps.client(APP), 'createCheckoutSession')

    const res = await call('POST', '/checkout', { planId: 3 })

    expect(res.status).toBe(403)
    expect(checkout).not.toHaveBeenCalled()
  })

  it('checkout sem planId -> 400', async () => {
    const res = await call('POST', '/checkout', {})

    expect(res.status).toBe(400)
  })

  it('409 do platform volta com o mesmo status e code', async () => {
    vi.spyOn(apps.client(APP), 'createCheckoutSession').mockRejectedValue(
      new PlatformError(409, 'SUBSCRIPTION_ALREADY_EXISTS', 'já existe'),
    )

    const res = await call('POST', '/checkout', { planId: 3 })

    expect(res.status).toBe(409)
    await expect(res.json()).resolves.toMatchObject({
      error: { code: 'SUBSCRIPTION_ALREADY_EXISTS' },
    })
  })

  it.each([
    new PlatformError(401, 'UNAUTHORIZED', ''),
    new PlatformError(503, 'PAYMENTS_UNAVAILABLE', ''),
    new PlatformRequestError('timeout', ''),
  ])('erro de apiKey, 5xx ou rede -> 502 (%s)', async error => {
    vi.spyOn(apps.client(APP), 'createCheckoutSession').mockRejectedValue(error)

    const res = await call('POST', '/checkout', { planId: 3 })

    expect(res.status).toBe(502)
  })

  it('portal devolve a URL com retorno ao portal do cliente', async () => {
    const portal = vi
      .spyOn(apps.client(APP), 'createBillingPortalSession')
      .mockResolvedValue({ url: 'https://billing.stripe.com/x' })

    const res = await call('POST', '/portal')

    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({
      url: 'https://billing.stripe.com/x',
    })
    expect(portal).toHaveBeenCalledWith(42, 'https://cliente.bitrix24.com.br/')
  })

  it('portal de não admin -> 403', async () => {
    verify.mockResolvedValue(claims(false))

    const res = await call('POST', '/portal')

    expect(res.status).toBe(403)
  })
})
