'use client'

import { useState } from 'react'
import { BX24Script } from '@/bitrix/bx24-script'
import { startCallsWorker } from './start-calls-worker'

export function CallsWorker() {
  const [started] = useState(() => ({ done: false }))

  return (
    <BX24Script
      onLoad={() => {
        window.BX24?.init(() => {
          if (started.done) return
          started.done = true
          // Página invisível: não há onde mostrar erro, e quem não atende linha
          // não pode ser incomodado.
          void startCallsWorker().catch(error =>
            console.warn('[thinkzap-calls] não iniciou', error),
          )
        })
      }}
    />
  )
}
