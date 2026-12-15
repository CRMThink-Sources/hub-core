'use client'

import { Aside } from '@/components/layouts/shared/aside/aside'
import { THINKZAP_ASIDE_CONFIG } from '@/components/layouts/shared/aside/thinkzap-aside-config'
import {
  THINKZAP_CAMPANHAS_HREF,
  THINKZAP_CAN_ACCESS_HREFS,
  THINKZAP_INSIGHTS_HREF,
  filterThinkzapAsideLinks,
} from '@/components/layouts/shared/aside/thinkzap-aside-links'
import { SessionProvider } from '@/providers/session-provider'
import { AplicationProvider } from '@/providers/aplication-provider'
import {
  ThinkzapAccessProvider,
  useThinkzapAccessState,
} from '@/providers/thinkzap-access-provider'
import { APP_CODES } from '@/shared/app/app-codes'
import { Montserrat } from 'next/font/google'
import { setLocale } from '@/i18n/provider'
import { saveInstallationLocale } from './thinkzap/_components/save-installation-locale'
import { useTranslation } from 'react-i18next'
import { useEffect, useMemo, useState } from 'react'
import { usePathname } from 'next/navigation'
import { isBitrixAdmin, isInsideIframe } from '@/bitrix'
import { AccessDeniedPanel } from './thinkzap/_components/access-denied-panel'
import { BitrixOnlyNotice } from './thinkzap/_components/bitrix-only-notice'
import { envConfig } from '@/shared/infra/env-config'

const THINKZAP_THEME_CLASS = 'theme-thinkzap'

const montSerrat = Montserrat({
  subsets: ['latin'],
  variable: '--font-montserrat',
})

function ThinkzapContent({ children }: { children: React.ReactNode }) {
  const { t: tCommon } = useTranslation('common')
  const { state: accessState } = useThinkzapAccessState()
  const pathname = usePathname()

  // Só o payload de `ready` decide. Enquanto carrega, `thinkzapAccess` é
  // `undefined` e nada é filtrado nem bloqueado — o render fica no indicador de
  // carregamento abaixo, em vez de piscar conteúdo.
  const thinkzapAccess =
    accessState.status === 'ready' ? accessState.access : undefined

  const canManageAccess =
    thinkzapAccess?.canManageAccess === true || isBitrixAdmin()

  const asideLinks = useMemo(() => {
    return filterThinkzapAsideLinks(THINKZAP_ASIDE_CONFIG.links, {
      canManageAccess,
      thinkzapAccess,
      thinkbotMenuEnabled: envConfig.thinkbotMenuEnabled,
    })
  }, [canManageAccess, thinkzapAccess])

  const accessBlocked = useMemo(() => {
    if (!pathname || !thinkzapAccess) return false
    if (
      THINKZAP_CAN_ACCESS_HREFS.some(href =>
        // `/thinkzap` só a raiz exata; as demais cobrem as subrotas.
        href === '/thinkzap' ? pathname === href : pathname.startsWith(href),
      ) &&
      !thinkzapAccess.canAccess
    ) {
      return true
    }
    if (
      pathname.startsWith('/thinkzap/bots') &&
      !thinkzapAccess.canAccessThinkbot
    ) {
      return true
    }
    /**
     * Sem gate de `canAccessFinance`: as rotas que ele protegia — `/financeiro` e
     * `/ativar-trial` — saíram com a cobrança antiga. A permissão continua existindo
     * e volta a ser lida quando a cobrança nova tiver tela.
     */
    if (pathname.startsWith('/thinkzap/administracao') && !canManageAccess) {
      return true
    }
    // Campanhas expõe telefone de contato: só o administrador abre a rota.
    if (pathname.startsWith(THINKZAP_CAMPANHAS_HREF) && !canManageAccess) {
      return true
    }
    // Insights mostra o desempenho de toda a equipe: só o administrador abre a rota.
    if (pathname.startsWith(THINKZAP_INSIGHTS_HREF) && !canManageAccess) {
      return true
    }
    return false
  }, [pathname, thinkzapAccess, canManageAccess])

  function handleLanguageChange(code: string) {
    setLocale(code)
    window.sessionStorage.setItem('locale', code)
    // Só na troca explícita: é o idioma dos avisos que o servidor gera sozinho.
    void saveInstallationLocale(code)
  }

  useEffect(() => {
    const locale = window.sessionStorage.getItem('locale')
    if (locale) setLocale(locale)
  }, [])

  useEffect(() => {
    document.body.classList.add(THINKZAP_THEME_CLASS)
    return () => document.body.classList.remove(THINKZAP_THEME_CLASS)
  }, [])

  return (
    <div
      className={`${THINKZAP_THEME_CLASS} ${montSerrat.variable} flex min-h-screen w-full`}
      style={{ fontFamily: 'var(--font-montserrat)' }}
    >
      <Aside
        {...THINKZAP_ASIDE_CONFIG}
        links={asideLinks}
        onLanguageChange={handleLanguageChange}
      />
      <main className="ml-64 w-full flex flex-col bg-white min-h-screen relative">
        {accessState.status === 'loading' ? (
          <div className="flex min-h-[50vh] items-center justify-center gap-2 py-12">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-primary" />
            <span className="animate-pulse text-sm font-medium text-muted-foreground">
              {tCommon('carregando')}
            </span>
          </div>
        ) : accessState.status === 'error' ||
          accessState.status === 'unauthenticated' ? (
          // Falha de leitura de permissão NÃO libera a tela.
          <div className="mx-auto mt-10 max-w-2xl rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-800">
            <p className="text-sm font-medium">
              Não foi possível verificar suas permissões
            </p>
            <p className="mt-1 text-sm">
              {accessState.status === 'error'
                ? accessState.message
                : 'Sessão expirada. Reabra a aplicação pelo Bitrix24.'}
            </p>
          </div>
        ) : (
          <>{accessBlocked ? <AccessDeniedPanel /> : children}</>
        )}
      </main>
    </div>
  )
}

/**
 * `checking` até o primeiro efeito: no SSR não há `window`, e decidir no render
 * daria HTML diferente entre servidor e cliente.
 */
type Embedding = 'checking' | 'inside' | 'outside'

export default function ThinkzapLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const [embedding, setEmbedding] = useState<Embedding>('checking')

  useEffect(() => {
    setEmbedding(isInsideIframe() ? 'inside' : 'outside')
  }, [])

  // Fora do iframe do Bitrix não há token nem BX24: os providers abaixo lançariam
  // `Token not found`. O gate vem antes deles para nada montar nem chamar a API.
  if (embedding === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-primary" />
      </div>
    )
  }

  if (embedding === 'outside') {
    return (
      <div
        className={`${THINKZAP_THEME_CLASS} ${montSerrat.variable}`}
        style={{ fontFamily: 'var(--font-montserrat)' }}
      >
        <BitrixOnlyNotice marketUrl={envConfig.thinkzapMarketUrl} />
      </div>
    )
  }

  return (
    <AplicationProvider appCode={APP_CODES.thinkzap}>
      <ThinkzapAccessProvider>
        <SessionProvider appCode={APP_CODES.thinkzap}>
          <ThinkzapContent>{children}</ThinkzapContent>
        </SessionProvider>
      </ThinkzapAccessProvider>
    </AplicationProvider>
  )
}
