'use client'

import { useEffect, useState } from 'react'
import {
  authenticateBitrixWithBackend,
  getBitrixAppInfoFromUrl,
  useBX24,
} from '@/bitrix'
import { writeAppToken } from '@/shared/auth/app-token-storage'

/** Vem de `placement.info()`: cada aba usa a mesma URL nos quatro placements. */
export type CardContext = {
  placement: string
  entityTypeId: number | null
  entityId: string | null
  /** Contexto cru do placement; o card de chamada lê o número e o `CALL_ID` daqui. */
  options: Record<string, string>
}

/** `crm.enum.ownertype`. Derivado do placement: `options` traz só o `ID`. */
const ENTITY_TYPE_BY_PLACEMENT: Record<string, number> = {
  CRM_LEAD_DETAIL_TAB: 1,
  CRM_DEAL_DETAIL_TAB: 2,
  CRM_CONTACT_DETAIL_TAB: 3,
  CRM_COMPANY_DETAIL_TAB: 4,
  // Botão acima da timeline: mesmo `ID` nas opções, outro placement.
  CRM_LEAD_DETAIL_ACTIVITY: 1,
  CRM_DEAL_DETAIL_ACTIVITY: 2,
  CRM_CONTACT_DETAIL_ACTIVITY: 3,
  CRM_COMPANY_DETAIL_ACTIVITY: 4,
}

function readCardContext(): CardContext | null {
  const info = window.BX24?.placement?.info?.()
  if (!info) return null

  return {
    placement: info.placement,
    entityTypeId: ENTITY_TYPE_BY_PLACEMENT[info.placement] ?? null,
    // A caixa da chave varia entre placements.
    entityId: info.options?.ID ?? info.options?.id ?? null,
    options: info.options ?? {},
  }
}

export type WidgetSession = {
  isAuthenticating: boolean
  authError: string | null
  appCode: string | null
  card: CardContext | null
}

/** Autentica o iframe no backend e lê o card. Precisa do `<BX24Script>` carregado. */
export function useWidgetSession(scriptLoaded: boolean): WidgetSession {
  const { ready: bx24Ready } = useBX24(scriptLoaded)
  const [isAuthenticating, setIsAuthenticating] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)
  const [appCode, setAppCode] = useState<string | null>(null)
  const [card, setCard] = useState<CardContext | null>(null)

  useEffect(() => {
    if (!scriptLoaded || !bx24Ready || typeof window === 'undefined') return

    const urlInfo = getBitrixAppInfoFromUrl()
    if (!urlInfo.domain) return

    let cancelled = false

    const authenticate = async () => {
      setIsAuthenticating(true)
      setAuthError(null)

      const result = await authenticateBitrixWithBackend()
      if (cancelled) return

      if (!result.ok) {
        setAuthError(result.error)
        setIsAuthenticating(false)
        return
      }

      // Widget não redireciona: `app.slug` é ignorado, só o `appCode` importa.
      writeAppToken(result.app.appCode, result.token)
      setCard(readCardContext())
      setAppCode(result.app.appCode)
      setIsAuthenticating(false)
    }

    void authenticate()

    window.BX24?.fitWindow?.()

    return () => {
      cancelled = true
    }
  }, [scriptLoaded, bx24Ready])

  return { isAuthenticating, authError, appCode, card }
}
