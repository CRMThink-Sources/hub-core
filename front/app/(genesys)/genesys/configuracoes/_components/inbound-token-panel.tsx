'use client'

import { useState } from 'react'

/** Direção inversa: separado do formulário para ninguém trocar um pelo outro. */
export function InboundTokenPanel({ token }: { token: string }) {
  const [copied, setCopied] = useState(false)
  const [revealed, setRevealed] = useState(false)

  async function copy() {
    await navigator.clipboard.writeText(token)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="max-w-2xl rounded-lg border border-slate-200 p-4">
      <h2 className="text-sm font-medium text-slate-900">
        Token para o Genesys
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Cole este valor na credencial da integração do Genesys. É com ele que a
        Data Action e o Trigger chamam o CRMThink.
      </p>

      <div className="mt-3 flex items-center gap-2">
        <code className="flex-1 truncate rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-700">
          {revealed ? token : '•'.repeat(40)}
        </code>
        <button
          type="button"
          onClick={() => setRevealed(v => !v)}
          className="cursor-pointer rounded-md border border-slate-300 px-3 py-2 text-xs"
        >
          {revealed ? 'Ocultar' : 'Mostrar'}
        </button>
        <button
          type="button"
          onClick={() => void copy()}
          className="cursor-pointer rounded-md border border-slate-300 px-3 py-2 text-xs"
        >
          {copied ? 'Copiado' : 'Copiar'}
        </button>
      </div>
    </div>
  )
}
