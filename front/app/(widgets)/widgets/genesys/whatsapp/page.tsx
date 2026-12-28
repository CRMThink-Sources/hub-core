'use client'

import { WhatsappPanel } from '../_components/whatsapp-panel'
import { WidgetShell } from '../_components/widget-shell'

export default function GenesysWhatsappWidgetPage() {
  return (
    <WidgetShell>
      {card =>
        card?.entityTypeId && card.entityId ? (
          <WhatsappPanel
            entityTypeId={card.entityTypeId}
            entityId={card.entityId}
          />
        ) : (
          <div className="p-4 text-sm text-slate-600">
            Esta aba precisa ser aberta de dentro de um card do CRM.
          </div>
        )
      }
    </WidgetShell>
  )
}
