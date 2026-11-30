'use client'

import { useTranslation } from 'react-i18next'
import { capitalizeFirst } from '../../_lib/send-format'
import type { CampaignFailureReason } from '../../_lib/thinkzap-campaigns-client'

type Props = {
  reasons: CampaignFailureReason[]
  locale: string
}

/**
 * O ranking dos motivos de falha, do mais frequente ao menos frequente (a ordem vem da
 * API). O texto é a frase pronta do servidor, no idioma da instalação, as mesmas do
 * comentário do CRM; entra só como nó de texto do React (vem do provedor).
 */
export function CampaignFailureReasons({ reasons, locale }: Props) {
  const { t } = useTranslation('thinkzap/campanhas')
  const number = new Intl.NumberFormat(locale)

  if (reasons.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('detail.reasonsEmpty')}
      </p>
    )
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-background">
      <table className="min-w-full text-left text-sm">
        <caption className="sr-only">{t('detail.reasonsTitle')}</caption>
        <thead>
          <tr className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
            <th scope="col" className="px-4 py-3 font-medium">
              {t('detail.reasonsReason')}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {t('detail.reasonsCode')}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              {t('detail.reasonsCount')}
            </th>
          </tr>
        </thead>
        <tbody>
          {reasons.map(reason => (
            <tr
              key={`${reason.code ?? 'none'}-${reason.reason}`}
              className="border-b border-border align-top last:border-b-0"
            >
              <td className="px-4 py-3 text-foreground">
                {capitalizeFirst(reason.reason)}
              </td>
              <td className="px-4 py-3 whitespace-nowrap text-muted-foreground tabular-nums">
                {reason.code ?? t('detail.reasonsNoCode')}
              </td>
              <td className="px-4 py-3 text-right text-foreground tabular-nums">
                {number.format(reason.count)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
