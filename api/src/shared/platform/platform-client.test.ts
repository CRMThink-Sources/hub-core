import { describe, expect, it, vi } from 'vitest'
import { PlatformClient } from './platform-client'
import { PlatformError, PlatformRequestError } from './platform.error'
import type { PlatformToken } from './platform.types'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(body === undefined ? '' : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function makeClient(now = Date.parse('2026-11-26T12:00:00Z')) {
  const fetchMock = vi.fn<typeof fetch>()
  let clock = now
  const client = new PlatformClient({
    baseUrl: 'https://platform.test/',
    apiKey: 'key-123',
    fetch: fetchMock,
    now: () => clock,
  })
  return {
    client,
    fetchMock,
    advance: (ms: number) => (clock += ms),
  }
}

const token: PlatformToken = {
  accessToken: 'tok-1',
  expiresAt: '2026-11-26T13:00:00Z',
  domain: 'cliente.bitrix24.com.br',
  clientEndpoint: 'https://cliente.bitrix24.com.br/rest/',
}

describe('PlatformClient', () => {
  it('envia apiKey e monta a URL sem barra dupla', async () => {
    const { client, fetchMock } = makeClient()
    fetchMock.mockResolvedValue(
      jsonResponse(200, { installationId: 7, appCode: 'crmthink.importsheet' }),
    )

    await client.getInstallation(7)

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://platform.test/v1/installations/7')
    expect(init?.method).toBe('GET')
    expect(new Headers(init?.headers).get('Authorization')).toBe(
      'Bearer key-123',
    )
  })

  it('converte o envelope de erro em PlatformError com status e code', async () => {
    const { client, fetchMock } = makeClient()
    fetchMock.mockResolvedValue(
      jsonResponse(409, {
        error: { code: 'SUBSCRIPTION_ALREADY_EXISTS', message: 'já existe' },
      }),
    )

    const error = await client
      .createCheckoutSession(7, 3)
      .catch((e: unknown) => e)

    expect(error).toBeInstanceOf(PlatformError)
    expect(error).toMatchObject({
      status: 409,
      code: 'SUBSCRIPTION_ALREADY_EXISTS',
    })
  })

  it('erro sem envelope vira HTTP_<status>', async () => {
    const { client, fetchMock } = makeClient()
    fetchMock.mockResolvedValue(new Response('Bad Gateway', { status: 502 }))

    await expect(client.listPlans()).rejects.toMatchObject({
      status: 502,
      code: 'HTTP_502',
    })
  })

  it('falha de rede vira PlatformRequestError', async () => {
    const { client, fetchMock } = makeClient()
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))

    const error = await client.listPlans().catch((e: unknown) => e)

    expect(error).toBeInstanceOf(PlatformRequestError)
    expect(error).toMatchObject({ kind: 'network' })
  })

  it('NO_SUBSCRIPTION vira null', async () => {
    const { client, fetchMock } = makeClient()
    fetchMock.mockResolvedValue(
      jsonResponse(404, { error: { code: 'NO_SUBSCRIPTION', message: '' } }),
    )

    await expect(client.getSubscription(7)).resolves.toBeNull()
  })

  it('outro 404 na assinatura propaga', async () => {
    const { client, fetchMock } = makeClient()
    fetchMock.mockResolvedValue(
      jsonResponse(404, {
        error: { code: 'INSTALLATION_NOT_FOUND', message: '' },
      }),
    )

    await expect(client.getSubscription(7)).rejects.toMatchObject({
      code: 'INSTALLATION_NOT_FOUND',
    })
  })

  it('checkout envia intent subscribe', async () => {
    const { client, fetchMock } = makeClient()
    fetchMock.mockResolvedValue(
      jsonResponse(201, { clientSecret: 'cs', sessionId: 's' }),
    )

    await client.createCheckoutSession(7, 3)

    const init = fetchMock.mock.calls[0]![1]
    expect(JSON.parse(init?.body as string)).toEqual({
      installationId: 7,
      planId: 3,
      intent: 'subscribe',
    })
  })

  describe('token', () => {
    it('guarda em cache até 5 min antes de vencer', async () => {
      const { client, fetchMock, advance } = makeClient()
      fetchMock.mockImplementation(() =>
        Promise.resolve(jsonResponse(200, token)),
      )

      await client.getToken(7)
      advance(54 * 60_000)
      await client.getToken(7)
      expect(fetchMock).toHaveBeenCalledTimes(1)

      advance(2 * 60_000)
      await client.getToken(7)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('chamadas simultâneas dividem uma busca', async () => {
      const { client, fetchMock } = makeClient()
      fetchMock.mockImplementation(() =>
        Promise.resolve(jsonResponse(200, token)),
      )

      const [a, b] = await Promise.all([client.getToken(7), client.getToken(7)])

      expect(a).toEqual(token)
      expect(b).toEqual(token)
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('refresh envia o token velho e substitui o cache', async () => {
      const { client, fetchMock } = makeClient()
      const renewed = { ...token, accessToken: 'tok-2' }
      fetchMock
        .mockResolvedValueOnce(jsonResponse(200, token))
        .mockResolvedValueOnce(jsonResponse(200, renewed))

      await client.getToken(7)
      await client.refreshToken(7, 'tok-1')

      const [url, init] = fetchMock.mock.calls[1]!
      expect(url).toBe('https://platform.test/v1/installations/7/token/refresh')
      expect(JSON.parse(init?.body as string)).toEqual({
        staleAccessToken: 'tok-1',
      })
      await expect(client.getToken(7)).resolves.toEqual(renewed)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('forgetToken força nova busca', async () => {
      const { client, fetchMock } = makeClient()
      fetchMock.mockImplementation(() =>
        Promise.resolve(jsonResponse(200, token)),
      )

      await client.getToken(7)
      client.forgetToken(7)
      await client.getToken(7)

      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('falha na busca não fica presa no single-flight', async () => {
      const { client, fetchMock } = makeClient()
      fetchMock
        .mockResolvedValueOnce(
          jsonResponse(503, { error: { code: 'TOKEN_REFRESH_BUSY' } }),
        )
        .mockResolvedValueOnce(jsonResponse(200, token))

      await expect(client.getToken(7)).rejects.toMatchObject({
        code: 'TOKEN_REFRESH_BUSY',
      })
      await expect(client.getToken(7)).resolves.toEqual(token)
    })
  })
})
