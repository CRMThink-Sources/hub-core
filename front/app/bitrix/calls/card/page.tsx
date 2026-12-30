'use client'

import { useState } from 'react'
import { BX24Script } from '@/bitrix/bx24-script'
import { localeFromBitrixLang } from '@/bitrix/bitrix-locale'
import en from '@/messages/en/thinkzap/calls.json'
import es from '@/messages/es/thinkzap/calls.json'
import pt from '@/messages/pt/thinkzap/calls.json'
import {
  callsChannelName,
  LINE_PREFIX,
  type CallStatusKind,
  type StatusMessage,
} from '@/shared/thinkzap-calls/call-status'

const TEXTS = { pt, en, es }

const STATUS_TEXT = {
  dialing: 'tabDialing',
  ongoing: 'tabOngoing',
  ended: 'tabEnded',
  noConnection: 'noConnection',
  micDenied: 'micDenied',
  lineDenied: 'lineDenied',
  callFailed: 'callFailed',
  notReady: 'notReady',
} as const satisfies Record<CallStatusKind, keyof typeof pt>

/**
 * Aba do ThinkZap no cartão de ligação: diz em que pé está a efetuada e, se ela
 * não saiu, o motivo. Quem sabe é a página de fundo; esta só pergunta e escuta.
 */
export default function BitrixCallCardPage() {
  const [locale, setLocale] = useState<keyof typeof TEXTS>('pt')
  const [status, setStatus] = useState<CallStatusKind | null>(null)
  const [started] = useState(() => ({ done: false }))

  const start = () => {
    if (started.done) return
    started.done = true

    const BX24 = window.BX24!
    setLocale(
      (localeFromBitrixLang(BX24.getLang?.()) ?? 'pt') as keyof typeof TEXTS,
    )

    const { CALL_ID, LINE_NUMBER } = BX24.placement!.info().options
    const auth = BX24.getAuth?.()
    // A aba aparece também nas ligações de outra telefonia.
    if (!auth || !LINE_NUMBER?.startsWith(LINE_PREFIX)) return

    const channel = new BroadcastChannel(callsChannelName(auth.domain))
    channel.onmessage = ({ data }) => {
      const message = data as StatusMessage
      if (message.kind !== 'status') return
      if (message.status.bitrixCallId === CALL_ID) {
        setStatus(message.status.kind)
      }
    }
    channel.postMessage({ kind: 'status?' } satisfies StatusMessage)
  }

  const texts = TEXTS[locale]

  return (
    <main className="p-4 text-sm">
      <BX24Script onLoad={() => window.BX24?.init(start)} />
      <p className="mb-2 font-bold">ThinkZap</p>
      <p role="status">
        {status ? texts[STATUS_TEXT[status]] : texts.tabEmpty}
      </p>
    </main>
  )
}
