import {
  Clock,
  MicOff,
  Phone,
  PhoneCall,
  PhoneMissed,
  PhoneOff,
  PhoneOutgoing,
  ShieldAlert,
  TriangleAlert,
  WifiOff,
  type LucideIcon,
} from 'lucide-react'
import type { CallStatusKind } from '@/shared/thinkzap-calls/call-status'

export type ViewKind = CallStatusKind | 'empty'

type Tone = 'live' | 'quiet' | 'problem'

const TONES: Record<Tone, string> = {
  // `primary` é claro demais para o branco do ícone.
  live: 'bg-accent-foreground text-white',
  quiet: 'bg-muted text-muted-foreground',
  problem: 'bg-amber-100 text-amber-700',
}

const VIEWS: Record<ViewKind, { icon: LucideIcon; tone: Tone }> = {
  empty: { icon: Phone, tone: 'quiet' },
  dialing: { icon: PhoneOutgoing, tone: 'live' },
  ongoing: { icon: PhoneCall, tone: 'live' },
  ended: { icon: PhoneOff, tone: 'quiet' },
  notAnswered: { icon: PhoneMissed, tone: 'problem' },
  noConnection: { icon: WifiOff, tone: 'problem' },
  micDenied: { icon: MicOff, tone: 'problem' },
  lineDenied: { icon: ShieldAlert, tone: 'problem' },
  callFailed: { icon: TriangleAlert, tone: 'problem' },
  notReady: { icon: Clock, tone: 'problem' },
}

type Props = {
  kind: ViewKind
  title: string
  hint: string
  phone?: string
  lineName?: string
}

export function CallStatusView({ kind, title, hint, phone, lineName }: Props) {
  const { icon: Icon, tone } = VIEWS[kind]

  return (
    <main className="theme-thinkzap flex min-h-dvh flex-col items-center justify-center bg-background p-6 text-center text-foreground">
      <div className="relative mb-5 size-20">
        {/* O único movimento da aba: diz que ainda está chamando. */}
        {kind === 'dialing' ? (
          <span className="absolute inset-0 rounded-full bg-primary opacity-30 motion-safe:animate-ping" />
        ) : null}
        <span
          className={`relative flex size-20 items-center justify-center rounded-full ${TONES[tone]}`}
        >
          <Icon className="size-8" aria-hidden />
        </span>
      </div>

      <div role="status" className="max-w-xs">
        <h1 className="text-lg font-semibold text-balance">{title}</h1>
        {hint ? (
          <p className="mt-1 text-sm text-pretty text-muted-foreground">
            {hint}
          </p>
        ) : null}
      </div>

      {phone ? (
        <div className="mt-6 w-full max-w-xs border-t border-border pt-4">
          <p className="font-medium tabular-nums">{phone}</p>
          {lineName ? (
            <p className="mt-0.5 text-sm text-muted-foreground">{lineName}</p>
          ) : null}
        </div>
      ) : null}
    </main>
  )
}
