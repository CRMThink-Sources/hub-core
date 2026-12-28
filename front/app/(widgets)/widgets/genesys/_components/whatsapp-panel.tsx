'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  CheckCheck,
  CircleAlert,
  Loader2,
  MessageCircle,
  Phone,
  Send,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  fetchCardPhones,
  formatPhone,
  phoneTypeLabel,
  type CardPhone,
} from '../_lib/card-phones'
import {
  fetchCardTemplateValues,
  prefillValues,
  type CardTemplateValues,
} from '../_lib/card-template-values'
import {
  getWhatsappTemplates,
  isValidParameterValue,
  sendWhatsappTemplate,
  type WhatsappTemplates,
} from '../_lib/whatsapp-client'
import { apiErrorMessage } from '../_lib/widget-client'

type Props = { entityTypeId: number; entityId: string }

type Feedback = { kind: 'success' | 'error'; text: string }

export function WhatsappPanel({ entityTypeId, entityId }: Props) {
  const [data, setData] = useState<WhatsappTemplates | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [phones, setPhones] = useState<CardPhone[] | null>(null)
  const [cardValues, setCardValues] = useState<CardTemplateValues | null>(null)

  const [phone, setPhone] = useState('')
  const [templateId, setTemplateId] = useState('')
  const [values, setValues] = useState<Record<string, string>>({})
  const [campaign, setCampaign] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  // Troca só com resposta do servidor: erro de rede pode ter enviado, e repetir a chave deduplica.
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    crypto.randomUUID(),
  )

  useEffect(() => {
    let cancelled = false

    getWhatsappTemplates()
      .then(result => {
        if (!cancelled) setData(result)
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setLoadError(apiErrorMessage(e, 'Falha ao carregar os templates.'))
        }
      })

    void fetchCardPhones(entityTypeId, entityId).then(result => {
      if (cancelled) return
      setPhones(result)
      const mobile = result.find(p => p.type === 'MOBILE') ?? result[0]
      if (mobile) setPhone(mobile.value)
    })

    void fetchCardTemplateValues(entityTypeId, entityId).then(result => {
      if (!cancelled) setCardValues(result)
    })

    return () => {
      cancelled = true
    }
  }, [entityTypeId, entityId])

  const template = useMemo(
    () => data?.templates.find(t => t.id === templateId) ?? null,
    [data, templateId],
  )

  function selectTemplate(id: string) {
    setTemplateId(id)
    setConfirming(false)
    setFeedback(null)

    const selected = data?.templates.find(t => t.id === id)
    if (selected && cardValues) {
      setValues(
        prefillValues(
          selected.variables.map(v => v.id),
          cardValues,
        ),
      )
    } else {
      setValues({})
    }
  }

  const invalidVariables =
    template?.variables.filter(
      v => !isValidParameterValue(values[v.id] ?? ''),
    ) ?? []
  const canSend =
    Boolean(template && phone) && invalidVariables.length === 0 && !sending

  async function send() {
    if (!template) return
    setSending(true)
    setFeedback(null)

    try {
      const result = await sendWhatsappTemplate({
        idempotencyKey,
        ownerTypeId: entityTypeId,
        ownerId: entityId,
        phone,
        responseId: template.id,
        parameters: template.variables.map(v => ({
          id: v.id,
          value: (values[v.id] ?? '').trim(),
        })),
        campaign: campaign.trim() || null,
      })

      if (result.status === 'pending') {
        // Mesma chave: o clique seguinte devolve o resultado deste envio, sem duplicar.
        setFeedback({
          kind: 'error',
          text: 'O envio anterior ainda está em andamento. Aguarde alguns segundos e tente de novo.',
        })
        return
      }
      if (result.status === 'send_unknown') {
        // Chave nova: reenviar passa a ser decisão do agente, depois de conferir.
        setIdempotencyKey(crypto.randomUUID())
        setFeedback({
          kind: 'error',
          text: 'Não foi possível confirmar se a mensagem saiu. Confira no Genesys ou com o cliente antes de reenviar.',
        })
        return
      }

      setFeedback({
        kind: 'success',
        text: 'Mensagem enviada. O status de entrega aparece na atividade do card.',
      })
      setIdempotencyKey(crypto.randomUUID())
      setTemplateId('')
      setValues({})
    } catch (e) {
      setFeedback({
        kind: 'error',
        text: apiErrorMessage(e, 'Não foi possível enviar a mensagem.'),
      })
    } finally {
      setConfirming(false)
      setSending(false)
    }
  }

  if (loadError) {
    return (
      <div className="p-5">
        <Notice tone="warning">{loadError}</Notice>
      </div>
    )
  }
  if (!data) return <PanelSkeleton />

  if (!data.configured) {
    return (
      <div className="p-5">
        <Notice tone="info">
          O envio de WhatsApp ainda não foi configurado. Um administrador
          precisa preencher a credencial de servidor e escolher o número
          remetente na tela de configuração do app Genesys.
        </Notice>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100">
            <MessageCircle className="h-5 w-5 text-emerald-700" />
          </span>
          <div>
            <h1 className="text-base font-semibold text-slate-900">
              Enviar WhatsApp
            </h1>
            <p className="text-xs text-slate-500">
              Template aprovado, enviado pelo Genesys
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600">
          <Phone className="h-3.5 w-3.5 text-slate-400" />
          Remetente
          <strong className="font-semibold text-slate-800">
            {data.sender}
          </strong>
        </span>
      </header>

      {feedback && (
        <Notice tone={feedback.kind === 'success' ? 'success' : 'warning'}>
          {feedback.text}
        </Notice>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="space-y-6 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <Step number={1} title="Para quem">
            {phones === null ? (
              <p className="text-sm text-slate-500">Lendo telefones do card…</p>
            ) : phones.length === 0 ? (
              <p className="text-sm text-amber-700">
                Este card não tem telefone cadastrado.
              </p>
            ) : (
              <select
                value={phone}
                onChange={e => {
                  setPhone(e.target.value)
                  setConfirming(false)
                }}
                className={cn(INPUT_CLASS, 'cursor-pointer')}
              >
                {phones.map(p => (
                  <option key={p.value} value={p.value}>
                    {formatPhone(p.value)} · {phoneTypeLabel(p.type)}
                    {p.owner ? ` · ${p.owner}` : ''}
                  </option>
                ))}
              </select>
            )}
          </Step>

          <Step number={2} title="Template">
            {data.templates.length === 0 ? (
              <p className="text-sm text-amber-700">
                Nenhum template de WhatsApp cadastrado no Genesys.
              </p>
            ) : (
              <select
                value={templateId}
                onChange={e => selectTemplate(e.target.value)}
                className={cn(INPUT_CLASS, 'cursor-pointer')}
              >
                <option value="">Escolha um template</option>
                {data.templates.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
          </Step>

          {template && (
            <Step number={3} title="Personalizar">
              <div className="space-y-3">
                {template.variables.map(v => {
                  const valid = isValidParameterValue(values[v.id] ?? '')
                  return (
                    <label key={v.id} className="block">
                      <span className="mb-1 flex items-center gap-2 text-sm text-slate-700">
                        <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                          {`{{${v.id}}}`}
                        </code>
                        {v.description ?? 'Variável'}
                      </span>
                      <input
                        value={values[v.id] ?? ''}
                        onChange={e => {
                          setValues(current => ({
                            ...current,
                            [v.id]: e.target.value,
                          }))
                          setConfirming(false)
                        }}
                        className={cn(
                          INPUT_CLASS,
                          !valid &&
                            'border-amber-400 focus:border-amber-500 focus:ring-amber-500/20',
                        )}
                      />
                    </label>
                  )
                })}

                <label className="block">
                  <span className="mb-1 block text-sm text-slate-700">
                    Campanha{' '}
                    <span className="text-xs text-slate-400">(opcional)</span>
                  </span>
                  <input
                    value={campaign}
                    onChange={e => setCampaign(e.target.value)}
                    maxLength={120}
                    placeholder="ex.: prospeccao_dezembro"
                    className={INPUT_CLASS}
                  />
                </label>

                {invalidVariables.length > 0 && (
                  <p className="flex items-center gap-1.5 text-xs text-amber-700">
                    <CircleAlert className="h-3.5 w-3.5" />
                    Preencha todas as variáveis com texto em uma linha só.
                  </p>
                )}
              </div>
            </Step>
          )}

          <footer className="border-t border-slate-100 pt-4">
            {confirming ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 px-4 py-3">
                <p className="text-sm text-emerald-900">
                  Enviar <strong>{template?.name}</strong> para{' '}
                  <strong>{formatPhone(phone)}</strong>?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    disabled={sending}
                    className="cursor-pointer rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-white disabled:cursor-not-allowed"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void send()}
                    disabled={!canSend}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {sending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Confirmar envio
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  disabled={!canSend}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                  Enviar WhatsApp
                </button>
              </div>
            )}
          </footer>
        </section>

        <aside className="lg:sticky lg:top-5 lg:self-start">
          <ChatPreview
            sender={data.sender}
            body={template?.body ?? null}
            values={values}
            buttons={template?.buttons ?? []}
          />
        </aside>
      </div>
    </div>
  )
}

const INPUT_CLASS =
  'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-xs outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'

function Step({
  number,
  title,
  children,
}: {
  number: number
  title: string
  children: React.ReactNode
}) {
  return (
    <div>
      <h2 className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-slate-800">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">
          {number}
        </span>
        {title}
      </h2>
      {children}
    </div>
  )
}

/** Mesma aparência de uma conversa no WhatsApp: é o que o cliente vai ver. */
function ChatPreview({
  sender,
  body,
  values,
  buttons,
}: {
  sender: string | null
  body: string | null
  values: Record<string, string>
  buttons: string[]
}) {
  const now = new Date().toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 shadow-xs">
      <div className="flex items-center gap-2.5 bg-[#075e54] px-4 py-3 text-white">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20">
          <MessageCircle className="h-4 w-4" />
        </span>
        <div className="leading-tight">
          <p className="text-sm font-medium">{sender ?? 'WhatsApp'}</p>
          <p className="text-[11px] text-white/70">Prévia da mensagem</p>
        </div>
      </div>

      <div className="min-h-72 bg-[#efeae2] p-4">
        {body ? (
          <div className="max-w-[92%] space-y-1">
            <div className="relative rounded-lg rounded-tl-none bg-white px-3 pt-2 pb-1.5 shadow-sm">
              <p className="text-[13px] leading-relaxed whitespace-pre-line text-slate-800">
                <PreviewBody body={body} values={values} />
              </p>
              <p className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-400">
                {now}
                <CheckCheck className="h-3 w-3" />
              </p>
            </div>
            {buttons.map(label => (
              <div
                key={label}
                className="rounded-lg bg-white py-2 text-center text-[13px] font-medium text-[#027eb5] shadow-sm"
              >
                {label}
              </div>
            ))}
          </div>
        ) : (
          <div className="flex h-64 items-center justify-center text-center text-sm text-slate-500">
            Escolha um template para ver
            <br />
            como a mensagem chega ao cliente.
          </div>
        )}
      </div>
    </div>
  )
}

/** Valor preenchido em destaque; variável vazia aparece como marcador. */
function PreviewBody({
  body,
  values,
}: {
  body: string
  values: Record<string, string>
}) {
  const parts = body.split(/(\{\{\s*\w+\s*\}\})/g)

  return (
    <>
      {parts.map((part, i) => {
        const id = /^\{\{\s*(\w+)\s*\}\}$/.exec(part)?.[1]
        if (!id) return <span key={i}>{part}</span>

        const value = values[id]?.trim()
        return value ? (
          <strong key={i} className="font-semibold">
            {value}
          </strong>
        ) : (
          <span
            key={i}
            className="rounded bg-amber-100 px-1 text-xs text-amber-800"
          >
            {part}
          </span>
        )
      })}
    </>
  )
}

function PanelSkeleton() {
  return (
    <div className="mx-auto max-w-5xl animate-pulse space-y-5 p-5">
      <div className="h-10 w-56 rounded-lg bg-slate-100" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="h-80 rounded-xl bg-slate-100" />
        <div className="h-80 rounded-xl bg-slate-100" />
      </div>
    </div>
  )
}

const TONE = {
  info: 'border-slate-200 bg-slate-50 text-slate-700',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
}

function Notice({
  tone,
  children,
}: {
  tone: keyof typeof TONE
  children: React.ReactNode
}) {
  return (
    <div className={cn('rounded-lg border p-3 text-sm', TONE[tone])}>
      {children}
    </div>
  )
}
