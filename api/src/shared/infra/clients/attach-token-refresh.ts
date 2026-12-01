import axios, {
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios'

// Respostas do Bitrix para token vencido ou trocado (reinstalação).
const EXPIRED_TOKEN_ERRORS = new Set(['expired_token', 'invalid_token'])

type RetryState = { tokenRefreshed?: boolean }

export function isExpiredTokenError(error: unknown): boolean {
  if (!axios.isAxiosError(error) || error.response?.status !== 401) return false
  const data = error.response.data as { error?: unknown } | undefined
  return typeof data?.error === 'string' && EXPIRED_TOKEN_ERRORS.has(data.error)
}

/**
 * Quando o Bitrix recusa o token, pede um novo uma única vez e repete a chamada.
 * Para token que vem do platform: o cache local pode estar com um token que o
 * platform já trocou, e o `/token/refresh` devolve o vigente sem girar de novo.
 */
export function attachTokenRefresh(
  client: AxiosInstance,
  refresh: (staleAccessToken: string) => Promise<string>,
): AxiosInstance {
  // Instância sem `interceptors` é axios mockado em teste unitário.
  if (typeof client.interceptors?.response?.use !== 'function') return client

  client.interceptors.response.use(undefined, async (error: unknown) => {
    if (!isExpiredTokenError(error) || !axios.isAxiosError(error)) {
      throw error
    }
    const config = error.config as
      | (InternalAxiosRequestConfig & RetryState)
      | undefined
    const params = (config?.params ?? {}) as Record<string, unknown>
    const stale = params.auth
    if (!config || config.tokenRefreshed || typeof stale !== 'string') {
      throw error
    }

    const fresh = await refresh(stale)
    const retry: InternalAxiosRequestConfig & RetryState = {
      ...config,
      params: { ...params, auth: fresh },
      tokenRefreshed: true,
    }
    return client.request(retry)
  })

  return client
}
