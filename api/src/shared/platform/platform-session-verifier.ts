import { createPublicKey, type JsonWebKey, type KeyObject } from 'node:crypto'
import jwt from 'jsonwebtoken'
import {
  InvalidPlatformSessionError,
  PlatformError,
  PlatformRequestError,
} from './platform.error'
import type { PlatformSessionClaims } from './platform.types'

export type PlatformSessionVerifierOptions = {
  platformUrl: string
  issuer: string
  appCode: string
  fetch?: typeof fetch
  now?: () => number
  /** Idade máxima do JWKS em cache; menor que a antecedência da rotação (10 min). */
  cacheMaxAgeMs?: number
  /** Intervalo mínimo entre recargas forçadas por `kid` desconhecido. */
  refetchCooldownMs?: number
}

export type PlatformSessionVerifier = (
  token: string,
) => Promise<PlatformSessionClaims>

const CLOCK_TOLERANCE_SECONDS = 30

type JwksCache = { keys: Map<string, KeyObject>; fetchedAt: number }

/**
 * Valida o JWT de sessão do platform localmente: RS256 com a chave do JWKS,
 * `iss`, `aud` (= appCode) e `exp`. Lança `InvalidPlatformSessionError` para
 * token ruim e `PlatformError`/`PlatformRequestError` quando o JWKS não carrega.
 */
export function createPlatformSessionVerifier(
  options: PlatformSessionVerifierOptions,
): PlatformSessionVerifier {
  const jwksUrl = `${options.platformUrl.replace(/\/+$/, '')}/.well-known/jwks.json`
  const fetchFn = options.fetch ?? fetch
  const now = options.now ?? Date.now
  const cacheMaxAgeMs = options.cacheMaxAgeMs ?? 5 * 60_000
  const refetchCooldownMs = options.refetchCooldownMs ?? 30_000

  let cache: JwksCache | null = null
  let pending: Promise<JwksCache> | null = null

  async function loadJwks(): Promise<JwksCache> {
    let response: Response
    try {
      response = await fetchFn(jwksUrl, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      })
    } catch {
      throw new PlatformRequestError('network', 'JWKS do platform sem resposta')
    }
    if (!response.ok) {
      throw new PlatformError(
        response.status,
        `HTTP_${response.status}`,
        'JWKS do platform indisponível',
      )
    }
    const body = (await response.json()) as { keys?: JsonWebKey[] }
    const keys = new Map<string, KeyObject>()
    for (const jwk of body.keys ?? []) {
      if (typeof jwk.kid !== 'string' || jwk.kty !== 'RSA') continue
      keys.set(jwk.kid, createPublicKey({ key: jwk, format: 'jwk' }))
    }
    return { keys, fetchedAt: now() }
  }

  function refresh(): Promise<JwksCache> {
    pending ??= loadJwks()
      .then(loaded => (cache = loaded))
      .finally(() => (pending = null))
    return pending
  }

  async function keyFor(kid: string): Promise<KeyObject | undefined> {
    let current =
      cache && now() - cache.fetchedAt <= cacheMaxAgeMs
        ? cache
        : await refresh()
    // kid desconhecido: o platform pode ter rotacionado a chave. A trava de
    // tempo impede que tokens forjados com kid aleatório martelem o JWKS.
    if (
      !current.keys.has(kid) &&
      now() - current.fetchedAt > refetchCooldownMs
    ) {
      current = await refresh()
    }
    return current.keys.get(kid)
  }

  return async function verifyPlatformSession(token) {
    const decoded = jwt.decode(token, { complete: true })
    const kid = decoded?.header.kid
    if (!decoded || typeof kid !== 'string') {
      throw new InvalidPlatformSessionError('token malformado ou sem kid')
    }

    const key = await keyFor(kid)
    if (!key) throw new InvalidPlatformSessionError('kid desconhecido')

    let payload: unknown
    try {
      payload = jwt.verify(token, key, {
        algorithms: ['RS256'],
        issuer: options.issuer,
        audience: options.appCode,
        clockTolerance: CLOCK_TOLERANCE_SECONDS,
        clockTimestamp: Math.floor(now() / 1000),
      })
    } catch (error) {
      throw new InvalidPlatformSessionError(
        error instanceof Error ? error.message : 'falha na verificação',
      )
    }

    return readClaims(payload, options.appCode)
  }
}

function readClaims(payload: unknown, appCode: string): PlatformSessionClaims {
  if (typeof payload !== 'object' || payload === null) {
    throw new InvalidPlatformSessionError('payload vazio')
  }
  const claims = payload as Record<string, unknown>
  if (!Number.isInteger(claims.installationId)) {
    throw new InvalidPlatformSessionError('installationId ausente')
  }
  if (typeof claims.domain !== 'string' || claims.domain === '') {
    throw new InvalidPlatformSessionError('domain ausente')
  }
  if (typeof claims.sub !== 'string' || claims.sub === '') {
    throw new InvalidPlatformSessionError('sub ausente')
  }

  return {
    sub: claims.sub,
    aud: appCode,
    iss: String(claims.iss),
    exp: Number(claims.exp),
    installationId: claims.installationId as number,
    memberId: typeof claims.memberId === 'string' ? claims.memberId : '',
    domain: claims.domain,
    isAdmin: claims.isAdmin === true,
    name: typeof claims.name === 'string' ? claims.name : '',
    departmentIds: Array.isArray(claims.departmentIds)
      ? claims.departmentIds.filter((id): id is number => Number.isInteger(id))
      : [],
  }
}
