import { generateKeyPairSync, type KeyObject } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { describe, expect, it, vi } from 'vitest'
import { createPlatformSessionVerifier } from './platform-session-verifier'
import {
  InvalidPlatformSessionError,
  PlatformRequestError,
} from './platform.error'

const ISSUER = 'https://platform.test'
const APP = 'crmthink.importsheet'
const NOW = Date.parse('2026-11-26T12:00:00Z')

function makeKey(kid: string) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  })
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256' }
  return { kid, privateKey, jwk }
}

const keyA = makeKey('a')
const keyB = makeKey('b')

function sign(
  privateKey: KeyObject,
  kid: string,
  overrides: Record<string, unknown> = {},
) {
  return jwt.sign(
    {
      installationId: 42,
      memberId: 'm1',
      domain: 'cliente.bitrix24.com.br',
      isAdmin: true,
      name: 'Fulano',
      departmentIds: [1, 2],
      iat: Math.floor(NOW / 1000),
      exp: Math.floor(NOW / 1000) + 900,
      ...overrides,
    },
    privateKey,
    {
      algorithm: 'RS256',
      keyid: kid,
      issuer: ISSUER,
      audience: APP,
      subject: '15',
    },
  )
}

function jwksResponse(keys: unknown[]) {
  return new Response(JSON.stringify({ keys }), { status: 200 })
}

function makeVerifier(jwks: unknown[][] = [[keyA.jwk]]) {
  let clock = NOW
  const fetchMock = vi.fn<typeof fetch>()
  for (const keys of jwks) fetchMock.mockResolvedValueOnce(jwksResponse(keys))
  const verify = createPlatformSessionVerifier({
    platformUrl: 'https://platform.test/',
    issuer: ISSUER,
    appCode: APP,
    fetch: fetchMock,
    now: () => clock,
  })
  return { verify, fetchMock, advance: (ms: number) => (clock += ms) }
}

describe('createPlatformSessionVerifier', () => {
  it('devolve as claims de um token válido', async () => {
    const { verify, fetchMock } = makeVerifier()

    const claims = await verify(sign(keyA.privateKey, 'a'))

    expect(fetchMock.mock.calls[0]![0]).toBe(
      'https://platform.test/.well-known/jwks.json',
    )
    expect(claims).toMatchObject({
      sub: '15',
      aud: APP,
      installationId: 42,
      domain: 'cliente.bitrix24.com.br',
      isAdmin: true,
      departmentIds: [1, 2],
    })
  })

  it('reaproveita o JWKS em cache', async () => {
    const { verify, fetchMock } = makeVerifier()

    await verify(sign(keyA.privateKey, 'a'))
    await verify(sign(keyA.privateKey, 'a'))

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('recusa audiência de outro app', async () => {
    const { verify } = makeVerifier()
    const token = jwt.sign(
      { installationId: 42, domain: 'x' },
      keyA.privateKey,
      {
        algorithm: 'RS256',
        keyid: 'a',
        issuer: ISSUER,
        audience: 'crmthink.clicksign2',
        subject: '15',
        expiresIn: 900,
      },
    )

    await expect(verify(token)).rejects.toBeInstanceOf(
      InvalidPlatformSessionError,
    )
  })

  it('recusa emissor diferente', async () => {
    const { verify } = makeVerifier()
    const token = jwt.sign(
      { installationId: 42, domain: 'x' },
      keyA.privateKey,
      {
        algorithm: 'RS256',
        keyid: 'a',
        issuer: 'https://outro.test',
        audience: APP,
        subject: '15',
        expiresIn: 900,
      },
    )

    await expect(verify(token)).rejects.toBeInstanceOf(
      InvalidPlatformSessionError,
    )
  })

  it('recusa token expirado além da tolerância de 30s', async () => {
    const { verify } = makeVerifier()
    const token = sign(keyA.privateKey, 'a', {
      exp: Math.floor(NOW / 1000) - 31,
    })

    await expect(verify(token)).rejects.toBeInstanceOf(
      InvalidPlatformSessionError,
    )
  })

  it('recusa assinatura de outra chave com o mesmo kid', async () => {
    const { verify } = makeVerifier()

    await expect(verify(sign(keyB.privateKey, 'a'))).rejects.toBeInstanceOf(
      InvalidPlatformSessionError,
    )
  })

  it('recusa token sem installationId inteiro', async () => {
    const { verify } = makeVerifier()

    await expect(
      verify(sign(keyA.privateKey, 'a', { installationId: '42' })),
    ).rejects.toBeInstanceOf(InvalidPlatformSessionError)
  })

  it('recusa token malformado', async () => {
    const { verify } = makeVerifier()

    await expect(verify('nao-e-jwt')).rejects.toBeInstanceOf(
      InvalidPlatformSessionError,
    )
  })

  it('kid novo recarrega o JWKS depois do intervalo mínimo (rotação)', async () => {
    const { verify, fetchMock, advance } = makeVerifier([
      [keyA.jwk],
      [keyA.jwk, keyB.jwk],
    ])
    await verify(sign(keyA.privateKey, 'a'))

    advance(31_000)
    const claims = await verify(sign(keyB.privateKey, 'b'))

    expect(claims.installationId).toBe(42)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('kid desconhecido dentro do intervalo mínimo não recarrega', async () => {
    const { verify, fetchMock } = makeVerifier()
    await verify(sign(keyA.privateKey, 'a'))

    await expect(verify(sign(keyB.privateKey, 'b'))).rejects.toBeInstanceOf(
      InvalidPlatformSessionError,
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('JWKS fora do ar vira PlatformRequestError, não sessão inválida', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))
    const verify = createPlatformSessionVerifier({
      platformUrl: 'https://platform.test',
      issuer: ISSUER,
      appCode: APP,
      fetch: fetchMock,
      now: () => NOW,
    })

    await expect(verify(sign(keyA.privateKey, 'a'))).rejects.toBeInstanceOf(
      PlatformRequestError,
    )
  })
})
