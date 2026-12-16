'use client'

import {
  AlertCircle,
  AudioLines,
  Loader2,
  MicOff,
  RotateCw,
} from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useState } from 'react'
import {
  apiErrorMessage,
  getCallRecording,
  type CallRecording,
} from '../_lib/widget-client'

// A Genesys transcodifica na primeira abertura; ~2 min cobre gravação longa.
const POLL_INTERVAL_MS = 5000
const MAX_POLLS = 24

type View =
  | { status: 'loading'; polls: number }
  | { status: 'error'; message: string }
  | CallRecording

/**
 * Aberta pelo link "Ouvir gravação" do card, via `/bitrix/login`, que já deixou
 * o token do app na sessão.
 */
export default function GenesysRecordingPage() {
  return (
    <Suspense fallback={<Loading text="Carregando…" />}>
      <RecordingPlayer />
    </Suspense>
  )
}

function RecordingPlayer() {
  const conversationId = useSearchParams().get('conversationId')
  const [view, setView] = useState<View>({ status: 'loading', polls: 0 })

  const load = useCallback(
    async (polls: number) => {
      if (!conversationId) return
      try {
        const result = await getCallRecording(conversationId)
        setView(
          result.status === 'processing' && polls < MAX_POLLS
            ? { status: 'loading', polls: polls + 1 }
            : result,
        )
      } catch (e) {
        setView({
          status: 'error',
          message: apiErrorMessage(e, 'Não foi possível buscar a gravação.'),
        })
      }
    },
    [conversationId],
  )

  useEffect(() => {
    if (view.status !== 'loading') return
    const timer = setTimeout(
      () => void load(view.polls),
      view.polls === 0 ? 0 : POLL_INTERVAL_MS,
    )
    return () => clearTimeout(timer)
  }, [view, load])

  const retry = () => setView({ status: 'loading', polls: 0 })

  if (!conversationId) {
    return <Notice icon={AlertCircle} text="Ligação não informada." />
  }

  switch (view.status) {
    case 'loading':
      return (
        <Loading
          text={
            view.polls === 0
              ? 'Buscando a gravação…'
              : 'A Genesys está preparando o áudio…'
          }
        />
      )
    case 'error':
      return (
        <Notice icon={AlertCircle} tone="error" text={view.message}>
          <RetryButton onClick={retry} />
        </Notice>
      )
    case 'none':
      return (
        <Notice
          icon={MicOff}
          text="Esta ligação não tem gravação na Genesys."
        />
      )
    case 'processing':
      return (
        <Notice icon={Loader2} text="O áudio ainda não ficou pronto.">
          <RetryButton onClick={retry} />
        </Notice>
      )
    case 'ready':
      return (
        <div className="space-y-4 p-6">
          <header className="flex items-center gap-2 text-slate-800">
            <AudioLines className="h-5 w-5 text-indigo-600" />
            <h1 className="text-base font-semibold">Gravação da ligação</h1>
          </header>

          {view.recordings.map((recording, index) => (
            <section
              key={recording.id}
              className="rounded-lg border border-slate-200 bg-slate-50 p-4"
            >
              {view.recordings.length > 1 && (
                <p className="mb-2 text-xs font-medium text-slate-500">
                  Trecho {index + 1}
                  {recording.startTime &&
                    ` · ${new Date(recording.startTime).toLocaleTimeString('pt-BR')}`}
                </p>
              )}
              <audio
                controls
                preload="metadata"
                src={recording.url}
                className="w-full"
                onError={() =>
                  setView({
                    status: 'error',
                    // A URL assinada expira: buscar de novo gera outra.
                    message: 'O link do áudio expirou ou falhou ao carregar.',
                  })
                }
              />
            </section>
          ))}

          <p className="font-mono text-xs text-slate-400">{conversationId}</p>
        </div>
      )
  }
}

function Loading({ text }: { text: string }) {
  return (
    <div className="flex min-h-50 flex-col items-center justify-center gap-3 p-6">
      <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
      <p className="text-sm text-slate-600">{text}</p>
    </div>
  )
}

function Notice({
  icon: Icon,
  text,
  tone = 'neutral',
  children,
}: {
  icon: typeof AlertCircle
  text: string
  tone?: 'neutral' | 'error'
  children?: React.ReactNode
}) {
  return (
    <div className="flex min-h-50 flex-col items-center justify-center gap-3 p-6 text-center">
      <Icon
        className={
          tone === 'error' ? 'h-7 w-7 text-amber-600' : 'h-7 w-7 text-slate-400'
        }
      />
      <p className="max-w-sm text-sm text-slate-600">{text}</p>
      {children}
    </div>
  )
}

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 active:bg-slate-100"
    >
      <RotateCw className="h-4 w-4" />
      Tentar de novo
    </button>
  )
}
