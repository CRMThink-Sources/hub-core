'use client'

import dynamic from 'next/dynamic'

/**
 * Handler do `PAGE_BACKGROUND_WORKER`: roda escondido em toda tela do Bitrix. Não
 * mostra nada e precisa responder rápido, senão o Bitrix remove o registro.
 */
const CallsWorker = dynamic(
  () => import('./calls-worker').then(m => m.CallsWorker),
  { ssr: false },
)

export default function BitrixCallsPage() {
  return <CallsWorker />
}
