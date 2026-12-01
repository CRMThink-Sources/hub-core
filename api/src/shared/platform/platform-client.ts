import { PlatformError, PlatformRequestError } from './platform.error'
import type {
  PlatformBillingPortalSession,
  PlatformCheckoutSession,
  PlatformInstallation,
  PlatformPlan,
  PlatformSubscription,
  PlatformToken,
} from './platform.types'

export type PlatformClientOptions = {
  baseUrl: string
  apiKey: string
  fetch?: typeof fetch
  now?: () => number
  timeoutMs?: number
}

// Folga para o token não vencer entre o cache e a chamada ao Bitrix.
const TOKEN_CACHE_MARGIN_MS = 5 * 60_000

type CachedToken = { token: PlatformToken; validUntil: number }

/** Cliente da API `/v1` do platform, autenticado pela apiKey de um app. */
export class PlatformClient {
  private readonly baseUrl: string
  private readonly fetchFn: typeof fetch
  private readonly now: () => number
  private readonly timeoutMs: number
  private readonly tokens = new Map<number, CachedToken>()
  private readonly pendingTokens = new Map<number, Promise<PlatformToken>>()

  constructor(private readonly options: PlatformClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '')
    this.fetchFn = options.fetch ?? fetch
    this.now = options.now ?? Date.now
    this.timeoutMs = options.timeoutMs ?? 10_000
  }

  getInstallation(installationId: number): Promise<PlatformInstallation> {
    return this.request('GET', `/v1/installations/${installationId}`)
  }

  async findInstallationByMemberId(
    memberId: string,
  ): Promise<PlatformInstallation | null> {
    const query = new URLSearchParams({ memberId })
    const list = await this.request<{ items: PlatformInstallation[] }>(
      'GET',
      `/v1/installations?${query.toString()}`,
    )
    return list.items[0] ?? null
  }

  /** Token Bitrix da instalação, em cache até 5 min antes de vencer. */
  getToken(installationId: number): Promise<PlatformToken> {
    const cached = this.tokens.get(installationId)
    if (cached && cached.validUntil > this.now()) {
      return Promise.resolve(cached.token)
    }

    // Requisições simultâneas da mesma instalação dividem uma única busca.
    const pending = this.pendingTokens.get(installationId)
    if (pending) return pending

    const fetching = this.request<PlatformToken>(
      'GET',
      `/v1/installations/${installationId}/token`,
    )
      .then(token => this.remember(installationId, token))
      .finally(() => this.pendingTokens.delete(installationId))
    this.pendingTokens.set(installationId, fetching)
    return fetching
  }

  /** Para quando o Bitrix recusa (`expired_token`) um token que veio do cache. */
  async refreshToken(
    installationId: number,
    staleAccessToken: string,
  ): Promise<PlatformToken> {
    const token = await this.request<PlatformToken>(
      'POST',
      `/v1/installations/${installationId}/token/refresh`,
      { staleAccessToken },
    )
    return this.remember(installationId, token)
  }

  forgetToken(installationId: number): void {
    this.tokens.delete(installationId)
  }

  /** Assinatura atual; `null` quando a instalação não tem nenhuma. */
  async getSubscription(
    installationId: number,
  ): Promise<PlatformSubscription | null> {
    try {
      return await this.request<PlatformSubscription>(
        'GET',
        `/v1/installations/${installationId}/subscription`,
      )
    } catch (error) {
      if (error instanceof PlatformError && error.code === 'NO_SUBSCRIPTION') {
        return null
      }
      throw error
    }
  }

  async listPlans(): Promise<PlatformPlan[]> {
    const list = await this.request<{ items: PlatformPlan[] }>(
      'GET',
      '/v1/plans',
    )
    return list.items
  }

  createCheckoutSession(
    installationId: number,
    planId: number,
  ): Promise<PlatformCheckoutSession> {
    return this.request('POST', '/v1/checkout-sessions', {
      installationId,
      planId,
      intent: 'subscribe',
    })
  }

  createBillingPortalSession(
    installationId: number,
    returnUrl: string,
  ): Promise<PlatformBillingPortalSession> {
    return this.request('POST', '/v1/billing-portal-sessions', {
      installationId,
      returnUrl,
    })
  }

  private remember(installationId: number, token: PlatformToken) {
    const validUntil = Date.parse(token.expiresAt) - TOKEN_CACHE_MARGIN_MS
    if (Number.isFinite(validUntil) && validUntil > this.now()) {
      this.tokens.set(installationId, { token, validUntil })
    } else {
      this.tokens.delete(installationId)
    }
    return token
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<T> {
    let response: Response
    try {
      response = await this.fetchFn(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.options.apiKey}`,
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      })
    } catch (error) {
      const timedOut =
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError')
      throw new PlatformRequestError(
        timedOut ? 'timeout' : 'network',
        `Platform sem resposta em ${method} ${path}`,
      )
    }

    const text = await response.text()
    const json = parseJson(text)

    if (!response.ok) {
      const error = readErrorEnvelope(json)
      throw new PlatformError(
        response.status,
        error?.code ?? `HTTP_${response.status}`,
        error?.message ?? `Platform respondeu ${response.status}`,
      )
    }

    return json as T
  }
}

function parseJson(text: string): unknown {
  if (text === '') return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function readErrorEnvelope(
  json: unknown,
): { code?: string; message?: string } | null {
  if (typeof json !== 'object' || json === null || !('error' in json)) {
    return null
  }
  const error = (json as { error: unknown }).error
  if (typeof error !== 'object' || error === null) return null
  const { code, message } = error as { code?: unknown; message?: unknown }
  return {
    code: typeof code === 'string' ? code : undefined,
    message: typeof message === 'string' ? message : undefined,
  }
}
