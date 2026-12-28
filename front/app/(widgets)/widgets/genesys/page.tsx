'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  SoftphonePanel,
  type WidgetConfig,
} from './_components/softphone-panel'
import {
  currentInteraction,
  type PefInbound,
  type PefInteraction,
  type ScreenPopData,
} from './_lib/pef-bridge'
import {
  apiErrorMessage,
  getWidgetConfig,
  registerCallActivity,
} from './_lib/widget-client'
import { WidgetShell } from './_components/widget-shell'
import { type CardContext } from './_lib/use-widget-session'
import { fetchCardPhones, matchesCardPhone } from './_lib/card-phones'

export default function GenesysWidgetPage() {
  return <WidgetShell>{card => <InteractionsPanel card={card} />}</WidgetShell>
}

function InteractionsPanel({ card }: { card: CardContext | null }) {
  const [config, setConfig] = useState<WidgetConfig | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lastPop, setLastPop] = useState<ScreenPopData | null>(null)
  const [activeCall, setActiveCall] = useState<PefInteraction | null>(null)
  const [callLogStatus, setCallLogStatus] = useState<string | null>(null)
  // O framework repete `disconnect` em reconexão; um registro por conversa basta.
  const registered = useRef(new Set<string>())

  useEffect(() => {
    let cancelled = false

    void getWidgetConfig()
      .then(result => {
        if (!cancelled) setConfig(result)
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(apiErrorMessage(e, 'Falha ao carregar a configuração.'))
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  const handleEvent = useCallback(
    (event: PefInbound) => {
      if (event.type === 'screenPop') setLastPop(event.data)
      if (event.type !== 'interactionSubscription') return

      const current = currentInteraction(event.data)
      const ended =
        current.isDisconnected ||
        current.isDone ||
        event.data.category === 'deallocate'

      // `deallocate` de ligação antiga chega minutos depois: só limpa se for a ativa.
      setActiveCall(prev =>
        ended ? (prev?.id === current.id ? null : prev) : current,
      )

      if (event.data.category !== 'disconnect') return
      if (!card?.entityTypeId || !card.entityId) return
      if (registered.current.has(current.id)) return

      registered.current.add(current.id)
      setCallLogStatus('Registrando a ligação no card…')

      const { entityTypeId, entityId } = card

      /**
       * O softphone atende a fila inteira com qualquer card aberto: sem conferir
       * o número, ligação de outro cliente (com tabulação e gravação) cairia
       * neste card. Telefones lidos agora pegam edição feita durante a ligação.
       */
      void (async () => {
        try {
          const phones = await fetchCardPhones(entityTypeId, entityId)
          const addresses = [current.displayAddress, current.calledNumber]

          if (!matchesCardPhone(phones, addresses)) {
            setCallLogStatus(
              'Ligação com número que não é deste card: não registrada aqui.',
            )
            return
          }

          await registerCallActivity({
            ownerTypeId: entityTypeId,
            ownerId: entityId,
            conversationId: current.id,
            direction: current.direction,
            phone: current.displayAddress || current.calledNumber || null,
            calledNumber: current.calledNumber || null,
            remoteName: current.remoteName || null,
            connectedTime: current.connectedTime ?? null,
            durationSeconds: current.interactionDurationSeconds ?? 0,
          })
          setCallLogStatus('Ligação registrada no card.')
        } catch (e: unknown) {
          registered.current.delete(current.id)
          setCallLogStatus(
            apiErrorMessage(e, 'Não foi possível registrar a ligação no card.'),
          )
        }
      })()
    },
    [card],
  )

  if (!card) {
    return (
      <div className="p-4 text-sm text-slate-600">
        Esta aba precisa ser aberta de dentro de um card do CRM.
      </div>
    )
  }

  if (error) {
    return (
      <div className="m-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        {error}
      </div>
    )
  }

  if (!config) {
    return <div className="p-4 text-sm text-slate-500">Carregando…</div>
  }

  return (
    <div className="space-y-4 p-4">
      <SoftphonePanel
        config={config}
        entityTypeId={card.entityTypeId}
        entityId={card.entityId}
        activeCall={activeCall}
        onEvent={handleEvent}
      />

      {callLogStatus && (
        <p className="text-xs text-slate-500">{callLogStatus}</p>
      )}

      {lastPop && (
        <p className="text-xs text-slate-400">
          Screen pop recebido:{' '}
          {lastPop.searchValue ?? lastPop.searchString ?? '—'}
        </p>
      )}
    </div>
  )
}
