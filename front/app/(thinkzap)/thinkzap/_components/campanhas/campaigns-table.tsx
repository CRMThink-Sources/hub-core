'use client'

import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { buttonVariants } from '@/components/ui/button'
import { formatPortalDate } from '@/lib/format-date'
import type { CampaignListItem } from '../../_lib/thinkzap-campaigns-client'
import { CampaignProgressBar } from './campaign-progress-bar'
import { campaignHref } from './campanhas-view'

type Props = {
  items: CampaignListItem[]
  locale: string
}

/**
 * Tabela das campanhas. Nomes de linha e de template entram só como nós de texto do
 * React (escapados): vêm do Bitrix e do provedor, não são confiáveis. O acesso ao
 * detalhe é o link "Detalhes" de cada linha, um link de verdade (serve ao teclado, ao
 * leitor de tela e ao "abrir em nova aba").
 */
export function CampaignsTable({ items, locale }: Props) {
  const { t } = useTranslation('thinkzap/campanhas')
  const number = new Intl.NumberFormat(locale)

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-background">
      <table className="min-w-full text-left text-sm">
        <caption className="sr-only">{t('table.caption')}</caption>
        <thead>
          <tr className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
            <th scope="col" className="px-4 py-3 font-medium">
              {t('table.startedAt')}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {t('table.line')}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {t('table.template')}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              {t('table.recipients')}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {t('table.progress')}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              <span className="sr-only">{t('table.open')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map(item => {
            const startedAt = formatPortalDate(item.startedAt, locale)
            return (
              <tr
                key={item.id}
                className="border-b border-border align-middle last:border-b-0 hover:bg-muted/30"
              >
                <td className="px-4 py-3 font-medium whitespace-nowrap text-foreground tabular-nums">
                  {startedAt}
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  {item.line.name}
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  {item.template ? item.template.name : t('table.textTemplate')}
                </td>
                <td className="px-4 py-3 text-right text-foreground tabular-nums">
                  {number.format(item.progress.total)}
                </td>
                <td className="px-4 py-3">
                  <CampaignProgressBar
                    progress={item.progress}
                    locale={locale}
                  />
                </td>
                <td className="px-4 py-3 text-right">
                  <Link
                    href={campaignHref(item.id)}
                    aria-label={t('table.openAria', { startedAt })}
                    className={buttonVariants({
                      variant: 'outline',
                      size: 'sm',
                    })}
                  >
                    {t('table.open')}
                  </Link>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
