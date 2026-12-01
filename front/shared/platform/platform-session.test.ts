import { describe, expect, it, vi } from 'vitest'
import {
  createPlatformSession,
  PlatformSessionError,
  renewDelayMs,
} from './platform-session'

const auth = {
  access_token: 'bx-token',
  domain: 'cliente.bitrix24.com.br',
  member_id: 'm1',
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status })
}

describe('createPlatformSession', () => {
  it('troca o auth do BX24 pelo JWT do platform', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(200, {
        token: 'jwt',
        expiresAt: '2026-11-26T12:15:00Z',
        installationId: 42,
        user: { id: '15', name: 'Fulano', isAdmin: true },
      }),
    )

    const session = await createPlatformSession({
      platformUrl: 'https://platform.test',
      appCode: 'crmthink.importsheet',
      auth,
      fetchFn,
    })

    expect(session).toEqual({
      token: 'jwt',
      expiresAt: '2026-11-26T12:15:00Z',
      installationId: 42,
      isAdmin: true,
    })
    const [url, init] = fetchFn.mock.calls[0]
    expect(url).toBe('https://platform.test/v1/sessions')
    expect(JSON.parse(init?.body as string)).toEqual({
      appCode: 'crmthink.importsheet',
      accessToken: 'bx-token',
      domain: 'cliente.bitrix24.com.br',
      memberId: 'm1',
    })
  })

  it('sem PLATFORM_URL -> NOT_CONFIGURED sem chamar a rede', async () => {
    const fetchFn = vi.fn<typeof fetch>()

    await expect(
      createPlatformSession({ platformUrl: '', appCode: 'x', auth, fetchFn }),
    ).rejects.toMatchObject({ code: 'NOT_CONFIGURED' })
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('erro do platform vira o code do envelope', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        jsonResponse(403, { error: { code: 'INSTALLATION_NOT_ACTIVE' } }),
      )

    await expect(
      createPlatformSession({
        platformUrl: 'https://platform.test',
        appCode: 'x',
        auth,
        fetchFn,
      }),
    ).rejects.toMatchObject({ code: 'INSTALLATION_NOT_ACTIVE' })
  })

  it('falha de rede -> NETWORK_ERROR', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new TypeError('Failed to fetch'))

    const error = await createPlatformSession({
      platformUrl: 'https://platform.test',
      appCode: 'x',
      auth,
      fetchFn,
    }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(PlatformSessionError)
    expect(error).toMatchObject({ code: 'NETWORK_ERROR' })
  })

  it('resposta sem token -> UNKNOWN', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(200, {}))

    await expect(
      createPlatformSession({
        platformUrl: 'https://platform.test',
        appCode: 'x',
        auth,
        fetchFn,
      }),
    ).rejects.toMatchObject({ code: 'UNKNOWN' })
  })
})

describe('renewDelayMs', () => {
  const now = Date.parse('2026-11-26T12:00:00Z')

  it('renova 1 min antes de vencer', () => {
    expect(renewDelayMs('2026-11-26T12:15:00Z', now)).toBe(14 * 60_000)
  })

  it('nunca menos de 10s', () => {
    expect(renewDelayMs('2026-11-26T12:00:30Z', now)).toBe(10_000)
  })

  it('data inválida -> 10s', () => {
    expect(renewDelayMs('x', now)).toBe(10_000)
  })
})
