'use client'

import Link from 'next/link'
import { CrownIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

export function PremiumBadge() {
  const { t } = useTranslation('importsheet/premium')
  return (
    <span className="inline-flex h-5 items-center gap-1 rounded-full bg-amber-50 px-2 text-[11px] font-medium text-amber-700 ring-1 ring-amber-600/20 ring-inset">
      <CrownIcon className="size-3" />
      {t('badge')}
    </span>
  )
}

/** Aviso com atalho para Pagamentos, para quem esbarra num recurso Premium. */
export function PremiumBanner({ message }: { message: string }) {
  const { t } = useTranslation('importsheet/premium')
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
      <div className="flex items-center gap-2 text-sm text-amber-900">
        <CrownIcon className="size-4 shrink-0 text-amber-600" />
        <span>{message}</span>
      </div>
      <Button
        size="sm"
        nativeButton={false}
        render={<Link href="/importsheet/pagamentos" />}
      >
        <CrownIcon />
        {t('verPlanos')}
      </Button>
    </div>
  )
}
