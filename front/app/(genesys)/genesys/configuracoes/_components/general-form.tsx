'use client'

import { useState } from 'react'
import {
  apiErrorMessage,
  GENESYS_REGIONS,
  saveOrgConfig,
  type OrgConfig,
} from '../../_lib/genesys-client'
import { ErrorBox, Field, Hint, INPUT_CLASS, SaveButton } from './form-parts'

type Props = {
  config: OrgConfig
  onSaved: (config: OrgConfig) => void
}

/** Região e credencial servem à telefonia e ao WhatsApp. Secret sempre vazio: campo com máscara faria salvar a máscara. */
export function GeneralForm({ config, onSaved }: Props) {
  const [region, setRegion] = useState(config.region)
  const [clientId, setClientId] = useState(config.clientId ?? '')
  const [clientSecret, setClientSecret] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    setSaving(true)
    setError(null)

    try {
      onSaved(
        await saveOrgConfig({
          region,
          pefAppName: config.pefAppName,
          clientId: clientId.trim() || null,
          clientSecret: clientSecret.trim() || null,
        }),
      )
      setClientSecret('')
    } catch (e) {
      setError(apiErrorMessage(e, 'Falha ao salvar a configuração.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      onSubmit={e => {
        e.preventDefault()
        void submit()
      }}
      className="max-w-2xl space-y-4"
    >
      <Field label="Região">
        <select
          value={region}
          onChange={e => setRegion(e.target.value)}
          className={INPUT_CLASS}
        >
          {GENESYS_REGIONS.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <Hint>
          É o endereço em que o parceiro entra no Genesys. Região errada aponta
          softphone e API para a nuvem errada.
        </Hint>
      </Field>

      <div className="rounded-lg border border-slate-200 p-3">
        <p className="text-sm font-medium text-slate-700">
          Credencial de servidor
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Necessária para ler gravação e detalhes das ligações e para enviar
          WhatsApp. O softphone no card funciona sem ela.
        </p>

        <div className="mt-3 space-y-3">
          <Field label="Client ID">
            <input
              value={clientId}
              onChange={e => setClientId(e.target.value)}
              autoComplete="off"
              className={INPUT_CLASS}
            />
            {config.serverCredentials && (
              <Hint>
                Apagar e salvar remove a credencial e desliga gravação, detalhes
                das ligações e WhatsApp.
              </Hint>
            )}
          </Field>

          <Field label="Client Secret">
            <input
              type="password"
              value={clientSecret}
              onChange={e => setClientSecret(e.target.value)}
              autoComplete="new-password"
              placeholder={
                config.serverCredentials
                  ? 'Preencha para substituir'
                  : undefined
              }
              className={INPUT_CLASS}
            />
            <Hint>
              OAuth client do tipo <strong>Client Credentials</strong>. A função
              precisa de permissão de conversa, gravação e analytics; para
              WhatsApp, também respostas prontas e integrações de mensagem.
            </Hint>
          </Field>
        </div>
      </div>

      {error && <ErrorBox>{error}</ErrorBox>}

      <SaveButton saving={saving} />
      <p className="text-xs text-slate-500">
        Com credencial preenchida, salvar autentica no Genesys na hora; se não
        passar, nada é gravado.
      </p>
    </form>
  )
}
