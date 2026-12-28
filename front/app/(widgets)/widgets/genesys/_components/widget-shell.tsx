'use client'

import { useState, type ReactNode } from 'react'
import { BX24Script } from '@/bitrix'
import { AplicationProvider } from '@/providers/aplication-provider'
import { useWidgetSession, type CardContext } from '../_lib/use-widget-session'

/** Autenticação e estados de carga comuns às abas do Genesys no card. */
export function WidgetShell({
  children,
}: {
  children: (card: CardContext | null) => ReactNode
}) {
  const [scriptLoaded, setScriptLoaded] = useState(false)
  const { isAuthenticating, authError, appCode, card } =
    useWidgetSession(scriptLoaded)

  return (
    <div>
      <BX24Script onLoad={() => setScriptLoaded(true)} />

      {isAuthenticating && (
        <div className="flex min-h-50 items-center justify-center p-6">
          <div className="flex flex-col items-center gap-3">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
            <p className="text-sm text-slate-600">Autenticando...</p>
          </div>
        </div>
      )}

      {authError && (
        <div className="m-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-800">
          <p className="text-sm font-medium">Erro na autenticação</p>
          <p className="mt-1 text-sm">{authError}</p>
        </div>
      )}

      {appCode && (
        <AplicationProvider appCode={appCode}>
          {children(card)}
        </AplicationProvider>
      )}
    </div>
  )
}
