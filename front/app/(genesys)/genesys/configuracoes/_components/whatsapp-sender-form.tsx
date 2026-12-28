'use client'

import { useEffect, useState } from 'react'
import {
  apiErrorMessage,
  listWhatsappIntegrations,
  saveOrgConfig,
  type OrgConfig,
  type WhatsappIntegration,
} from '../../_lib/genesys-client'

type Props = {
  config: OrgConfig
  onSaved: (config: OrgConfig) => void
}

/** Só aparece com credencial de servidor: o envio de template sai do nosso servidor. */
export function WhatsappSenderForm({ config, onSaved }: Props) {
  const [integrations, setIntegrations] = useState<
    WhatsappIntegration[] | null
  >(null)
  const [selected, setSelected] = useState(config.whatsappIntegrationId ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    listWhatsappIntegrations()
      .then(result => {
        if (!cancelled) setIntegrations(result)
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setIntegrations([])
          setError(
            apiErrorMessage(e, 'Falha ao listar os números de WhatsApp.'),
          )
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  async function save() {
    setSaving(true)
    setError(null)

    try {
      onSaved(
        await saveOrgConfig({
          region: config.region,
          pefAppName: config.pefAppName,
          whatsappIntegrationId: selected || null,
        }),
      )
    } catch (e) {
      setError(apiErrorMessage(e, 'Falha ao salvar o número de WhatsApp.'))
    } finally {
      setSaving(false)
    }
  }

  const unchanged = selected === (config.whatsappIntegrationId ?? '')

  return (
    <div className="max-w-2xl space-y-3">
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-700">
          Número remetente
        </span>
        <select
          value={selected}
          onChange={e => setSelected(e.target.value)}
          disabled={!integrations}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">
            {integrations
              ? 'Desligado (sem envio de WhatsApp)'
              : 'Carregando...'}
          </option>
          {integrations?.map(i => (
            <option key={i.id} value={i.id}>
              {i.name}
              {i.phoneNumber ? ` · ${i.phoneNumber}` : ''}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-xs text-slate-500">
          Integração de WhatsApp do Genesys que envia os templates disparados
          pela aba &quot;Genesys - WhatsApp&quot; do card. A função do OAuth
          client precisa ler respostas prontas e integrações de mensagem, e
          criar mensagens.
        </span>
      </label>

      {error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          {error}
        </div>
      )}

      <button
        type="button"
        onClick={() => void save()}
        disabled={saving || unchanged || !integrations}
        className="cursor-pointer rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        {saving ? 'Salvando...' : 'Salvar número'}
      </button>
    </div>
  )
}
