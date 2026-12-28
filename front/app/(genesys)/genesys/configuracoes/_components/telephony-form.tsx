'use client'

import { useState } from 'react'
import {
  apiErrorMessage,
  saveOrgConfig,
  type OrgConfig,
} from '../../_lib/genesys-client'
import { ErrorBox, Field, Hint, INPUT_CLASS, SaveButton } from './form-parts'

type Props = {
  config: OrgConfig
  onSaved: (config: OrgConfig) => void
}

/** Só o que é do softphone; região e credencial ficam na aba Geral. */
export function TelephonyForm({ config, onSaved }: Props) {
  const [pefAppName, setPefAppName] = useState(config.pefAppName ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    setSaving(true)
    setError(null)

    try {
      onSaved(
        await saveOrgConfig({
          region: config.region,
          pefAppName: pefAppName.trim() || null,
        }),
      )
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
      <Field label="appName do framework.js (opcional)">
        <input
          value={pefAppName}
          onChange={e => setPefAppName(e.target.value)}
          autoComplete="off"
          placeholder="LeonoraCapitalCRMFink"
          className={INPUT_CLASS}
        />
        <Hint>
          O valor de <code>config.name</code> no <code>framework.js</code>{' '}
          enviado em Admin &gt; Integrations. É o que liga o softphone da aba
          &quot;Genesys - Ligação&quot; a essa integração.
        </Hint>
      </Field>

      {error && <ErrorBox>{error}</ErrorBox>}

      <SaveButton
        saving={saving}
        disabled={pefAppName.trim() === (config.pefAppName ?? '')}
      />
    </form>
  )
}
