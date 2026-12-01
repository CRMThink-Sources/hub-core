'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { BX24Auth } from '@/bitrix'
import { envConfig } from '@/shared/infra/env-config'
import {
  createPlatformSession,
  PlatformSessionError,
  renewDelayMs,
  type PlatformSession,
  type PlatformSessionErrorCode,
} from './platform-session'

export type PlatformSessionState =
  | { status: 'loading' }
  | { status: 'active'; session: PlatformSession }
  | { status: 'error'; code: PlatformSessionErrorCode }

const RETRY_AFTER_FAILED_RENEW_MS = 30_000

/**
 * O token do `getAuth` pode estar vencido; `refreshAuth` pede outro ao Bitrix.
 * Sem `refreshAuth` (SDK antigo), usa o que houver.
 */
function readBitrixAuth(): Promise<BX24Auth | null> {
  const bx24 = window.BX24
  if (!bx24) return Promise.resolve(null)
  if (bx24.refreshAuth) {
    return new Promise(resolve => bx24.refreshAuth!(auth => resolve(auth)))
  }
  const auth = bx24.getAuth?.()
  return Promise.resolve(auth || null)
}

/**
 * Sessão do platform para as telas de assinatura. Precisa do BX24 pronto
 * (`BX24Script` + `useBX24`). Renova antes de vencer; se a renovação falhar com
 * a sessão ativa, mantém a atual e tenta de novo em 30s.
 */
export function usePlatformSession(
  appCode: string,
  bx24Ready: boolean,
): PlatformSessionState {
  const [state, setState] = useState<PlatformSessionState>({
    status: 'loading',
  })
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const active = useRef(false)

  const schedule = useCallback((run: () => void, delay: number) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(run, delay)
  }, [])

  const connect = useCallback(async () => {
    try {
      const auth = await readBitrixAuth()
      if (!auth) throw new PlatformSessionError('BITRIX_TOKEN_REJECTED')
      const session = await createPlatformSession({
        platformUrl: envConfig.platformUrl,
        appCode,
        auth,
      })
      active.current = true
      setState({ status: 'active', session })
      schedule(() => void connect(), renewDelayMs(session.expiresAt))
    } catch (error) {
      if (active.current) {
        schedule(() => void connect(), RETRY_AFTER_FAILED_RENEW_MS)
        return
      }
      setState({
        status: 'error',
        code: error instanceof PlatformSessionError ? error.code : 'UNKNOWN',
      })
    }
  }, [appCode, schedule])

  useEffect(() => {
    if (!envConfig.platformUrl) {
      setState({ status: 'error', code: 'NOT_CONFIGURED' })
      return
    }
    if (!bx24Ready) return
    void connect()
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [bx24Ready, connect])

  return state
}
