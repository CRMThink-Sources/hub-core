'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Building2,
  Loader2,
  Phone,
  PhoneCall,
  PhoneOutgoing,
  Smartphone,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  buildEmbedUrl,
  isFromPef,
  parseInbound,
  postToPef,
  type PefInbound,
  type PefInteraction,
} from '../_lib/pef-bridge'
import {
  fetchCardPhones,
  formatPhone,
  isSameNumber,
  phoneTypeLabel,
  toDialable,
  type CardPhone,
} from '../_lib/card-phones'

export type WidgetConfig = {
  region: string
  pefAppName: string | null
  embedUrl: string
  ready: boolean
}

type Props = {
  config: WidgetConfig
  entityTypeId: number | null
  entityId: string | null
  /** Ligação em curso no softphone; `null` quando não há nenhuma. */
  activeCall: PefInteraction | null
  onEvent: (event: PefInbound) => void
}

// O framework demora uns segundos para publicar o `add`; sem resposta nisso, o clique se perdeu.
const PENDING_TIMEOUT_MS = 10_000

export function SoftphonePanel({
  config,
  entityTypeId,
  entityId,
  activeCall,
  onEvent,
}: Props) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [phones, setPhones] = useState<CardPhone[] | null>(null)
  // Carregado ≠ logado, mas o framework só publica quando algo acontece: esperar
  // mensagem para liberar o botão o prendia para sempre num softphone ocioso.
  const [frameLoaded, setFrameLoaded] = useState(false)
  const [pendingNumber, setPendingNumber] = useState<string | null>(null)

  const src = config.ready
    ? buildEmbedUrl(config.embedUrl, {
        appName: config.pefAppName,
        crmDomain: window.location.origin,
      })
    : null

  useEffect(() => {
    if (entityTypeId === null || !entityId) return

    let cancelled = false

    void fetchCardPhones(entityTypeId, entityId).then(result => {
      if (!cancelled) setPhones(result)
    })

    return () => {
      cancelled = true
    }
  }, [entityTypeId, entityId])

  useEffect(() => {
    if (!src) return

    function handle(event: MessageEvent) {
      if (!isFromPef(event, config.embedUrl)) return

      const message = parseInbound(event.data)
      if (message) onEvent(message)
    }

    window.addEventListener('message', handle)
    return () => window.removeEventListener('message', handle)
  }, [src, config.embedUrl, onEvent])

  useEffect(() => {
    if (activeCall) setPendingNumber(null)
  }, [activeCall])

  useEffect(() => {
    if (!pendingNumber) return

    const timer = setTimeout(() => setPendingNumber(null), PENDING_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [pendingNumber])

  function dial(phone: CardPhone) {
    setPendingNumber(phone.value)
    postToPef(frameRef.current, config.embedUrl, {
      type: 'clickToDial',
      data: { number: toDialable(phone.value), autoPlace: true, type: 'call' },
    })
  }

  if (!config.ready) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        Região do Genesys ainda não configurada. Escolha a região na tela de
        Configurações do app.
      </div>
    )
  }

  const activeAddress = activeCall
    ? activeCall.calledNumber || activeCall.displayAddress || ''
    : ''
  const busy = Boolean(activeCall) || pendingNumber !== null

  return (
    <div className="w-full max-w-100 space-y-3">
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900">
          Telefones do card
        </h2>

        {phones === null ? (
          <div className="h-14 animate-pulse rounded-lg bg-slate-100" />
        ) : phones.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-sm text-slate-500">
            Nenhum telefone neste card.
          </p>
        ) : (
          <ul className="space-y-2">
            {phones.map(phone => (
              <PhoneRow
                key={phone.value}
                phone={phone}
                call={
                  activeCall && isSameNumber(phone.value, activeAddress)
                    ? activeCall
                    : null
                }
                pending={pendingNumber === phone.value}
                disabled={
                  pendingNumber !== phone.value && (!frameLoaded || busy)
                }
                onDial={() => {
                  if (!pendingNumber) dial(phone)
                }}
              />
            ))}
          </ul>
        )}

        {!frameLoaded && phones && phones.length > 0 && (
          <p className="text-xs text-slate-500">Carregando o softphone…</p>
        )}
      </section>

      <iframe
        ref={frameRef}
        src={src ?? undefined}
        title="Genesys"
        onLoad={() => setFrameLoaded(true)}
        // Lista recomendada pela Genesys para o WebRTC; `hid` é o controle de headset.
        allow="camera *; microphone *; autoplay *; hid *; clipboard-write *"
        // O PEF é desenhado para coluna estreita; esticado, os painéis internos quebram.
        className="h-140 w-full rounded-lg border border-slate-200"
      />
    </div>
  )
}

function PhoneRow({
  phone,
  call,
  pending,
  disabled,
  onDial,
}: {
  phone: CardPhone
  call: PefInteraction | null
  pending: boolean
  disabled: boolean
  onDial: () => void
}) {
  const TypeIcon = phone.type === 'MOBILE' ? Smartphone : Building2
  const label = [phoneTypeLabel(phone.type), phone.owner]
    .filter(Boolean)
    .join(' · ')

  return (
    <li
      className={cn(
        'flex items-center gap-3 rounded-lg border bg-white px-3 py-2.5 transition-colors',
        call?.isConnected
          ? 'border-emerald-300 bg-emerald-50'
          : call
            ? 'border-amber-300 bg-amber-50'
            : 'border-slate-200',
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
        <TypeIcon className="size-4" aria-hidden />
      </span>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-900 tabular-nums">
          {formatPhone(phone.value)}
        </p>
        <p className="truncate text-xs text-slate-500">{label}</p>
      </div>

      {call ? (
        <CallStatus call={call} />
      ) : (
        <button
          type="button"
          onClick={onDial}
          disabled={disabled}
          aria-busy={pending}
          aria-label={`Ligar para ${formatPhone(phone.value)}`}
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-white shadow-sm transition',
            'bg-emerald-600 hover:bg-emerald-700 active:scale-95',
            'focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 focus-visible:outline-none',
            'disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none disabled:active:scale-100',
          )}
        >
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Discando…
            </>
          ) : (
            <>
              <Phone className="size-4" aria-hidden />
              Ligar
            </>
          )}
        </button>
      )}
    </li>
  )
}

function CallStatus({ call }: { call: PefInteraction }) {
  const elapsed = useElapsed(call.isConnected ? call.connectedTime : undefined)

  if (!call.isConnected) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-amber-100 px-2.5 py-1.5 text-sm font-medium text-amber-800">
        <PhoneOutgoing className="size-4 animate-pulse" aria-hidden />
        Chamando…
      </span>
    )
  }

  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-emerald-100 px-2.5 py-1.5 text-sm font-medium text-emerald-800 tabular-nums">
      <PhoneCall className="size-4" aria-hidden />
      {elapsed ?? 'Em ligação'}
    </span>
  )
}

/** `mm:ss` desde `since`, atualizado a cada segundo. */
function useElapsed(since: string | undefined): string | null {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!since) return

    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [since])

  if (!since) return null

  const seconds = Math.max(0, Math.floor((now - Date.parse(since)) / 1000))
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0')
  const ss = String(seconds % 60).padStart(2, '0')

  return `${mm}:${ss}`
}
