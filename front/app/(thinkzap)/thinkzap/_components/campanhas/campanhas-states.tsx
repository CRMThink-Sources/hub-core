'use client'

import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { ArrowLeftIcon, InboxIcon, Loader2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'

const NS = 'thinkzap/campanhas'

export function CampanhasLoading() {
  const { t } = useTranslation(NS)
  return (
    <div
      role="status"
      className="flex items-center gap-2 rounded-lg border border-border bg-background p-6 text-sm text-muted-foreground"
    >
      <Loader2Icon className="size-4 animate-spin" aria-hidden />
      {t('states.loading')}
    </div>
  )
}

export function CampanhasEmpty() {
  const { t } = useTranslation(NS)
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-background p-10 text-center">
      <InboxIcon className="size-8 text-muted-foreground" aria-hidden />
      <h2 className="text-base font-medium text-foreground">
        {t('states.emptyTitle')}
      </h2>
      <p className="text-sm text-muted-foreground">
        {t('states.emptyDescription')}
      </p>
    </div>
  )
}

export function CampanhasError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation(NS)
  return (
    <div
      role="alert"
      className="rounded-lg border border-border bg-background p-6"
    >
      <h2 className="text-base font-medium text-foreground">
        {t('states.errorTitle')}
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {t('states.errorDescription')}
      </p>
      <Button
        type="button"
        variant="outline"
        className="mt-4"
        onClick={onRetry}
      >
        {t('states.retry')}
      </Button>
    </div>
  )
}

export function CampanhasSessionExpired() {
  const { t } = useTranslation(NS)
  return (
    <p className="text-sm text-muted-foreground">
      {t('states.sessionExpired')}
    </p>
  )
}

/** Volta à lista, preservando o contexto do iframe do Bitrix (a URL é a do app). */
export function BackToCampaigns() {
  const { t } = useTranslation(NS)
  return (
    <Link
      href="/thinkzap/campanhas"
      className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeftIcon className="size-4" aria-hidden />
      {t('detail.back')}
    </Link>
  )
}

/** Toda negação da API (outra instalação, inexistente, vencida) cai aqui, igual. */
export function CampanhaNotFound() {
  const { t } = useTranslation(NS)
  return (
    <div
      role="alert"
      className="rounded-lg border border-border bg-background p-6"
    >
      <h2 className="text-base font-medium text-foreground">
        {t('detail.notFound')}
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {t('detail.notFoundDescription')}
      </p>
    </div>
  )
}
