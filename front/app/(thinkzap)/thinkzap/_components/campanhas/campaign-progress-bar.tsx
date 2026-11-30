'use client'

import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import {
  SEGMENT_TONE,
  progressSegments,
  type CampaignProgress,
} from '../../_lib/campaign-progress'

type Props = {
  progress: CampaignProgress
  locale: string
  /** Mostra a legenda com o número de cada faixa; a tabela usa só a barra. */
  showLegend?: boolean
}

/**
 * Barra de andamento da campanha: faixas exclusivas (lidos, entregues, enviados,
 * aguardando, sem confirmação, falhas) que somam 100%. A cor nunca é o único sinal: o
 * texto alternativo e a legenda trazem o rótulo e o número de cada faixa.
 */
export function CampaignProgressBar({
  progress,
  locale,
  showLegend = false,
}: Props) {
  const { t } = useTranslation('thinkzap/campanhas')
  const number = new Intl.NumberFormat(locale)
  const segments = progressSegments(progress)
  const visible = segments.filter(segment => segment.count > 0)

  const summary = visible
    .map(
      segment =>
        `${t(SEGMENT_TONE[segment.segment].labelKey)}: ${number.format(segment.count)}`,
    )
    .join('; ')

  return (
    <div className="flex min-w-40 flex-col gap-1.5">
      <div
        role="img"
        aria-label={t('progressAria', { summary: summary || '0' })}
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
      >
        {visible.map(segment => (
          <div
            key={segment.segment}
            className={cn(SEGMENT_TONE[segment.segment].barClassName)}
            style={{ width: `${segment.percent}%` }}
          />
        ))}
      </div>
      {showLegend && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {visible.map(segment => (
            <li key={segment.segment} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className={cn(
                  'size-2 rounded-full',
                  SEGMENT_TONE[segment.segment].barClassName,
                )}
              />
              <span>
                {t(SEGMENT_TONE[segment.segment].labelKey)}:{' '}
                <span className="tabular-nums text-foreground">
                  {number.format(segment.count)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
