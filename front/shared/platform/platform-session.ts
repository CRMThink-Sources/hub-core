export type PlatformSession = {
  token: string
  expiresAt: string
  installationId: number
  isAdmin: boolean
}

export type PlatformSessionErrorCode =
  | 'NOT_CONFIGURED'
  | 'NETWORK_ERROR'
  | 'INSTALLATION_NOT_ACTIVE'
  | 'INSTALLATION_NOT_FOUND'
  | 'BITRIX_TOKEN_REJECTED'
  | 'ORIGIN_NOT_ALLOWED'
  | 'UNKNOWN'
  | (string & {})

export class PlatformSessionError extends Error {
  constructor(readonly code: PlatformSessionErrorCode) {
    super(`Sessão do platform indisponível (${code})`)
    this.name = 'PlatformSessionError'
  }
}

export type BitrixAuthForSession = {
  access_token: string
  domain: string
  member_id: string
}

/**
 * Troca o auth do BX24 pelo JWT curto do platform. O platform confere o token
 * no Bitrix; o front nunca escolhe a instalação.
 */
export async function createPlatformSession(input: {
  platformUrl: string
  appCode: string
  auth: BitrixAuthForSession
  fetchFn?: typeof fetch
}): Promise<PlatformSession> {
  if (!input.platformUrl) throw new PlatformSessionError('NOT_CONFIGURED')

  let response: Response
  try {
    response = await (input.fetchFn ?? fetch)(
      `${input.platformUrl}/v1/sessions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appCode: input.appCode,
          accessToken: input.auth.access_token,
          domain: input.auth.domain,
          memberId: input.auth.member_id,
        }),
      },
    )
  } catch {
    throw new PlatformSessionError('NETWORK_ERROR')
  }

  const body = (await response.json().catch(() => null)) as {
    token?: unknown
    expiresAt?: unknown
    installationId?: unknown
    user?: { isAdmin?: unknown }
    error?: { code?: unknown }
  } | null

  if (!response.ok) {
    const code = body?.error?.code
    throw new PlatformSessionError(typeof code === 'string' ? code : 'UNKNOWN')
  }
  if (
    typeof body?.token !== 'string' ||
    typeof body.expiresAt !== 'string' ||
    typeof body.installationId !== 'number'
  ) {
    throw new PlatformSessionError('UNKNOWN')
  }

  return {
    token: body.token,
    expiresAt: body.expiresAt,
    installationId: body.installationId,
    isAdmin: body.user?.isAdmin === true,
  }
}

const RENEW_BEFORE_MS = 60_000
const MIN_RENEW_MS = 10_000

/** Renova 1 min antes de vencer, nunca em menos de 10s. */
export function renewDelayMs(expiresAt: string, now = Date.now()): number {
  const expires = Date.parse(expiresAt)
  if (!Number.isFinite(expires)) return MIN_RENEW_MS
  return Math.max(expires - now - RENEW_BEFORE_MS, MIN_RENEW_MS)
}
