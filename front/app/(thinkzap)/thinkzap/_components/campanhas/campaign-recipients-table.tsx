'use client'

import { useTranslation } from 'react-i18next'
import { AlertTriangleIcon } from 'lucide-react'
import { formatPortalDate } from '@/lib/format-date'
import { capitalizeFirst } from '../../_lib/send-format'
import type { CampaignRecipient } from '../../_lib/thinkzap-campaigns-client'
import { SendStatusBadge } from '../envios/send-status-badge'

type Props = {
  items: CampaignRecipient[]
  locale: string
}

/**
 * Tabela dos destinatários de uma campanha. Telefone e motivo entram só como nós de
 * texto do React (escapados): vêm do Bitrix e do provedor. Sem confirmação do provedor,
 * o motivo manda conferir a conversa antes de reenviar: a mensagem pode ter sido
 * entregue.
 */
export function CampaignRecipientsTable({ items, locale }: Props) {
  const { t } = useTranslation('thinkzap/campanhas')

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-background">
      <table className="min-w-full text-left text-sm">
        <caption className="sr-only">{t('recipients.caption')}</caption>
        <thead>
          <tr className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
            <th scope="col" className="px-4 py-3 font-medium">
              {t('recipients.destination')}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {t('recipients.createdAt')}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {t('recipients.status')}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {t('recipients.reason')}
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map(item => (
            <tr
              key={item.id}
              className="border-b border-border align-top last:border-b-0"
            >
              <td className="px-4 py-3 whitespace-nowrap text-foreground tabular-nums">
                {item.destination}
              </td>
              <td className="px-4 py-3 whitespace-nowrap text-muted-foreground tabular-nums">
                {formatPortalDate(item.createdAt, locale)}
              </td>
              <td className="px-4 py-3">
                <SendStatusBadge status={item.status} />
              </td>
              <td className="px-4 py-3 text-muted-foreground">
                {item.failureReason ? (
                  <>
                    <span>{capitalizeFirst(item.failureReason)}</span>
                    {item.status === 'UNKNOWN' && (
                      <span className="mt-1 flex items-start gap-1 text-xs text-amber-800 dark:text-amber-400">
                        <AlertTriangleIcon
                          className="mt-px size-3.5 shrink-0"
                          aria-hidden
                        />
                        {t('recipients.unconfirmedWarning')}
                      </span>
                    )}
                  </>
                ) : (
                  <span aria-hidden="true">{t('recipients.noReason')}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
