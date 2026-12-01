'use client'

import Link from 'next/link'
import { CrownIcon, FileTextIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import type { DocumentUsage } from '../data/use-settings'

export function FreeUsageBanner({ usage }: { usage: DocumentUsage }) {
  const { t, i18n } = useTranslation('clicksign/configuracoes')
  const exhausted = usage.used >= usage.limit
  const resetsAt = new Date(usage.resetsAt).toLocaleDateString(i18n.language, {
    timeZone: 'America/Sao_Paulo',
  })

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-5 ${
        exhausted ? 'border-amber-200 bg-amber-50' : 'border-border bg-card'
      }`}
    >
      <div className="flex items-center gap-3">
        <div
          className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${
            exhausted
              ? 'bg-amber-100 text-amber-600'
              : 'bg-muted text-muted-foreground'
          }`}
        >
          <FileTextIcon className="size-5" />
        </div>
        <div>
          <p className="text-sm font-semibold text-foreground">
            {t('freeUsageTitle', { used: usage.used, limit: usage.limit })}
          </p>
          <p className="text-sm text-muted-foreground">
            {exhausted
              ? t('freeUsageExhausted', { date: resetsAt })
              : t('freeUsageHint', { date: resetsAt })}
          </p>
        </div>
      </div>
      <Button
        nativeButton={false}
        render={<Link href="/clicksign/pagamentos" />}
      >
        <CrownIcon />
        {t('premiumCta')}
      </Button>
    </div>
  )
}
