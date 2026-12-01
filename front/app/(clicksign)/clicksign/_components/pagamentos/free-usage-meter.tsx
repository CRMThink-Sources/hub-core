'use client'

import { useTranslation } from 'react-i18next'
import { useSettings } from '../data/use-settings'

/** "3/5 documentos este mês" no card do plano gratuito. Assinante: nada. */
export function FreeUsageMeter() {
  const { t, i18n } = useTranslation('clicksign/configuracoes')
  const { usage } = useSettings()
  if (!usage) return null

  const exhausted = usage.used >= usage.limit
  const percent =
    usage.limit > 0 ? Math.min(100, (usage.used / usage.limit) * 100) : 100
  const date = new Date(usage.resetsAt).toLocaleDateString(i18n.language, {
    timeZone: 'America/Sao_Paulo',
  })

  return (
    <div className="mt-4 w-full max-w-sm">
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <span className="text-muted-foreground">
          {t('freeUsageMeterLabel')}
        </span>
        <span className="font-semibold text-foreground tabular-nums">
          {usage.used}/{usage.limit}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={t('freeUsageMeterLabel')}
        aria-valuemin={0}
        aria-valuemax={usage.limit}
        aria-valuenow={Math.min(usage.used, usage.limit)}
        className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={`h-full rounded-full ${exhausted ? 'bg-amber-500' : 'bg-primary'}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <p
        className={`mt-1.5 text-xs ${exhausted ? 'text-amber-700' : 'text-muted-foreground'}`}
      >
        {t(exhausted ? 'freeUsageMeterExhausted' : 'freeUsageMeterResets', {
          date,
        })}
      </p>
    </div>
  )
}
