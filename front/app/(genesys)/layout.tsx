'use client'

import { Aside } from '@/components/layouts/shared/aside/aside'
import { GENESYS_ASIDE_CONFIG } from '@/components/layouts/shared/aside/genesys-aside-config'
import { AplicationProvider } from '@/providers/aplication-provider'
import { APP_CODES } from '@/shared/app/app-codes'
import { Montserrat } from 'next/font/google'
import { setLocale } from '@/i18n/provider'
import { useEffect } from 'react'

const montSerrat = Montserrat({
  subsets: ['latin'],
  variable: '--font-montserrat',
})

function GenesysContent({ children }: { children: React.ReactNode }) {
  function handleLanguageChange(code: string) {
    setLocale(code)
    window.sessionStorage.setItem('locale', code)
  }

  useEffect(() => {
    const locale = window.sessionStorage.getItem('locale')
    if (locale) setLocale(locale)
  }, [])

  return (
    <div
      className={`${montSerrat.variable} flex min-h-screen w-full`}
      style={{ fontFamily: 'var(--font-montserrat)' }}
    >
      <Aside
        {...GENESYS_ASIDE_CONFIG}
        onLanguageChange={handleLanguageChange}
      />
      <main className="ml-64 w-full flex flex-col bg-white min-h-screen relative">
        {children}
      </main>
    </div>
  )
}

/** Sem provider de permissões: só quem administra a integração abre esta tela. */
export default function GenesysLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <AplicationProvider appCode={APP_CODES.genesys}>
      <GenesysContent>{children}</GenesysContent>
    </AplicationProvider>
  )
}
