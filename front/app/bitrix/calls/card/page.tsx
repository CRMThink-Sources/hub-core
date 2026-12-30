'use client'

import { useState } from 'react'
import { BX24Script } from '@/bitrix/bx24-script'

/**
 * Teste da aba `CALL_CARD` no cartão de ligação. Mostra o que o Bitrix entrega à
 * aba e os comandos que a página de fundo manda ao cartão, para saber se dá para
 * exibir aqui o motivo de uma ligação que falhou.
 */
export default function BitrixCallCardPage() {
  const [lines, setLines] = useState<string[]>([])
  const [started] = useState(() => ({ done: false }))

  const log = (label: string, data: unknown) =>
    setLines(previous => [
      ...previous,
      `${new Date().toLocaleTimeString()} ${label} ${JSON.stringify(data)}`,
    ])

  const start = () => {
    if (started.done) return
    started.done = true

    log('aba aberta', window.BX24?.placement?.info().options)
    window.BX24?.placement?.call('getStatus', {}, status =>
      log('getStatus', status),
    )

    const auth = window.BX24?.getAuth?.()
    if (!auth) return log('sem autenticação', null)
    // Mesmo canal da página de fundo; só escuta.
    new BroadcastChannel(`thinkzap-calls:${auth.domain}`).onmessage = ({
      data,
    }) => log('canal', data)
  }

  return (
    <main className="p-4 font-mono text-xs break-all">
      <BX24Script onLoad={() => window.BX24?.init(start)} />
      <p className="mb-2 text-sm font-bold">ThinkZap: teste da aba</p>
      {lines.map((line, index) => (
        <p key={index}>{line}</p>
      ))}
    </main>
  )
}
