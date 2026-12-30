'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Loader2,
  Phone,
  PhoneCall,
  PhoneOff,
  PhoneOutgoing,
} from 'lucide-react'
import { WidgetShell } from '../_components/widget-shell'
import type { WidgetConfig } from '../_components/softphone-panel'
import type { CardContext } from '../_lib/use-widget-session'
import {
  buildEmbedUrl,
  currentInteraction,
  isFromPef,
  parseInbound,
  postToPef,
  type PefInteraction,
} from '../_lib/pef-bridge'
import { formatPhone, isSameNumber, toDialable } from '../_lib/card-phones'
import {
  finishStatusCode,
  markDialed,
  parseCallCardOptions,
  wasDialed,
  type CallCardContext,
} from '../_lib/call-card'
import {
  apiErrorMessage,
  getWidgetConfig,
  registerCallActivity,
} from '../_lib/widget-client'

// O `onLoad` do iframe vem antes do framework ouvir mensagens; cedo demais, o clique se perde.
const DIAL_DELAY_MS = 1500
// Sem `add` nesse tempo (softphone deslogado, por exemplo), libera o botão manual.
const DIAL_TIMEOUT_MS = 15_000

type Phase =
  | 'loading'
  | 'dialing'
  | 'ringing'
  | 'connected'
  | 'ended'
  | 'manual'

export default function GenesysCallCardPage() {
  return (
    <WidgetShell>
      {card => {
        const call = card ? parseCallCardOptions(card.options) : null
        return call ? (
          <CallCardPanel call={call} card={card!} />
        ) : (
          <div className="p-4 text-sm text-slate-600">
            Esta aba funciona dentro do card de chamada do Bitrix.
          </div>
        )
      }}
    </WidgetShell>
  )
}

function CallCardPanel({
  call,
  card,
}: {
  call: CallCardContext
  card: CardContext
}) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [config, setConfig] = useState<WidgetConfig | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const [interaction, setInteraction] = useState<PefInteraction | null>(null)
  const [log, setLog] = useState<string[]>([])
  const finished = useRef(false)
  const connected = useRef(false)
  const pendingDial = useRef<ReturnType<typeof setTimeout> | null>(null)

  const note = useCallback((line: string) => {
    console.log('[genesys call card]', line)
    setLog(prev => [...prev, `${new Date().toLocaleTimeString()} ${line}`])
  }, [])

  useEffect(() => {
    note(`placement=${card.placement} options=${JSON.stringify(card.options)}`)
    // Descobre o que o card de chamada deixa a aba controlar (fechar sozinho, timer…).
    window.BX24?.placement?.getInterface?.(result =>
      note(`interface=${JSON.stringify(result)}`),
    )
  }, [card, note])

  useEffect(() => {
    let cancelled = false
    void getWidgetConfig()
      .then(result => !cancelled && setConfig(result))
      .catch(
        (e: unknown) =>
          !cancelled &&
          setError(apiErrorMessage(e, 'Falha ao carregar a configuração.')),
      )
    return () => {
      cancelled = true
    }
  }, [])

  const src = config?.ready
    ? buildEmbedUrl(config.embedUrl, {
        appName: config.pefAppName,
        crmDomain: window.location.origin,
      })
    : null

  const dial = useCallback(() => {
    if (!config) return
    setPhase('dialing')
    note(`clickToDial ${toDialable(call.phone)}`)
    postToPef(frameRef.current, config.embedUrl, {
      type: 'clickToDial',
      data: { number: toDialable(call.phone), autoPlace: true, type: 'call' },
    })
  }, [call, config, note])

  /**
   * O PEF se recarrega sozinho logo depois da primeira carga (visto na POC): o
   * clique mandado à instância que morreu se perde. Por isso cada carga reagenda
   * o envio, e só o `add` do número marca a ligação como discada.
   */
  function handleFrameLoad() {
    note('softphone carregado')
    if (pendingDial.current) clearTimeout(pendingDial.current)
    if (!call.outgoing) return setPhase('manual')
    if (wasDialed(window.sessionStorage, call.callId)) {
      note('softphone já confirmou esta ligação; não repete')
      return
    }
    pendingDial.current = setTimeout(() => {
      pendingDial.current = null
      dial()
    }, DIAL_DELAY_MS)
  }

  useEffect(
    () => () => {
      if (pendingDial.current) clearTimeout(pendingDial.current)
    },
    [],
  )

  useEffect(() => {
    if (phase !== 'dialing') return
    const timer = setTimeout(() => {
      note('softphone não respondeu ao clickToDial')
      setPhase('manual')
    }, DIAL_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [phase, note])

  const finish = useCallback(
    async (current: PefInteraction) => {
      if (finished.current) return
      finished.current = true

      const duration = current.interactionDurationSeconds ?? 0
      try {
        const userId = await bx24Call<{ ID: string }>('user.current', {})
        await bx24Call('telephony.externalCall.finish', {
          CALL_ID: call.callId,
          USER_ID: userId?.ID,
          DURATION: connected.current ? duration : 0,
          STATUS_CODE: finishStatusCode(connected.current),
          ADD_TO_CHAT: 0,
        })
        note('telephony.externalCall.finish ok')
        window.BX24?.placement?.call?.('enableAutoClose', {}, () =>
          note('enableAutoClose'),
        )
      } catch (e) {
        note(`finish falhou: ${String(e)}`)
      }

      if (!call.ownerTypeId || !call.ownerId) {
        note('ligação sem entidade do CRM: atividade Genesys não registrada')
        return
      }
      try {
        await registerCallActivity({
          ownerTypeId: call.ownerTypeId,
          ownerId: call.ownerId,
          conversationId: current.id,
          direction: current.direction,
          phone: current.displayAddress || current.calledNumber || null,
          calledNumber: current.calledNumber || null,
          remoteName: current.remoteName || null,
          connectedTime: current.connectedTime ?? null,
          durationSeconds: duration,
        })
        note('atividade Genesys registrada')
      } catch (e) {
        note(apiErrorMessage(e, 'atividade Genesys não registrada'))
      }
    },
    [call, note],
  )

  useEffect(() => {
    if (!src || !config) return

    function handle(event: MessageEvent) {
      if (!isFromPef(event, config!.embedUrl)) return
      const message = parseInbound(event.data)
      // Diagnóstico: mostra quando o PEF começa a falar, para achar o sinal de "pronto".
      if (message && message.type !== 'interactionSubscription') {
        note(`pef ${message.type}`)
      }
      if (message?.type !== 'interactionSubscription') return

      const current = currentInteraction(message.data)
      const address = current.calledNumber || current.displayAddress || ''
      // O softphone atende a fila inteira: só interessa a ligação deste card.
      if (!isSameNumber(call.phone, address)) return

      note(`${message.data.category} ${current.id}`)
      setInteraction(current)

      if (message.data.category === 'add') {
        markDialed(window.sessionStorage, call.callId)
        // O card do Bitrix fecha sozinho; com o softphone dentro, o áudio cairia junto.
        window.BX24?.placement?.call?.('disableAutoClose', {}, () =>
          note('disableAutoClose'),
        )
      }

      if (current.isConnected) {
        connected.current = true
        setPhase('connected')
      } else if (current.isDisconnected || current.isDone) {
        setPhase('ended')
      } else {
        setPhase('ringing')
      }

      if (message.data.category === 'disconnect') void finish(current)
    }

    window.addEventListener('message', handle)
    return () => window.removeEventListener('message', handle)
  }, [src, config, call, finish, note])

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
  if (!config.ready) {
    return (
      <div className="m-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        Região do Genesys ainda não configurada.
      </div>
    )
  }

  return (
    <div className="space-y-3 p-3">
      <CallHeader
        phone={call.phone}
        phase={phase}
        interaction={interaction}
        onDial={dial}
      />

      <iframe
        ref={frameRef}
        src={src ?? undefined}
        title="Genesys"
        onLoad={handleFrameLoad}
        allow="camera *; microphone *; autoplay *; hid *; clipboard-write *"
        className="h-120 w-full rounded-lg border border-slate-200"
      />

      <details className="text-xs text-slate-500">
        <summary>Diagnóstico da POC</summary>
        <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap">
          {log.join('\n')}
        </pre>
      </details>
    </div>
  )
}

function CallHeader({
  phone,
  phase,
  interaction,
  onDial,
}: {
  phone: string
  phase: Phase
  interaction: PefInteraction | null
  onDial: () => void
}) {
  const label: Record<Phase, string> = {
    loading: 'Abrindo o softphone…',
    dialing: 'Discando…',
    ringing: 'Chamando…',
    connected: 'Em ligação',
    ended: 'Ligação encerrada',
    manual: 'Pronto para ligar',
  }
  const Icon =
    phase === 'connected'
      ? PhoneCall
      : phase === 'ended'
        ? PhoneOff
        : phase === 'ringing'
          ? PhoneOutgoing
          : Phone

  return (
    <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
      <span className="flex size-9 items-center justify-center rounded-full bg-slate-100 text-slate-500">
        {phase === 'loading' || phase === 'dialing' ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Icon className="size-4" aria-hidden />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-900 tabular-nums">
          {formatPhone(phone)}
        </p>
        <p className="truncate text-xs text-slate-500">
          {label[phase]}
          {interaction?.remoteName ? ` · ${interaction.remoteName}` : ''}
        </p>
      </div>
      {phase === 'manual' && (
        <button
          type="button"
          onClick={onDial}
          className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-emerald-700"
        >
          <Phone className="size-4" aria-hidden />
          Ligar
        </button>
      )}
    </div>
  )
}

function bx24Call<T>(
  method: string,
  params: Record<string, unknown>,
): Promise<T | null> {
  return new Promise((resolve, reject) => {
    if (!window.BX24?.callMethod) return resolve(null)
    window.BX24.callMethod(method, params, result => {
      const error = result.error?.()
      if (error) return reject(new Error(String(error)))
      resolve((result.data?.() as T | undefined) ?? null)
    })
  })
}
