'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { axiosClicksign } from '@/infra/client/axios-clicksign'

export type ClicksignSettings = {
  fields: unknown
  verifySettings: unknown
  contactSettings: unknown
  dealSettings: unknown
  groups: unknown
}

/** Envios do mês no plano gratuito; `resetsAt` é ISO. */
export type DocumentUsage = { used: number; limit: number; resetsAt: string }

// `premium`: a instalação pode usar os recursos da aba Extra.
// `usage`: só vem sem assinatura (assinante não tem limite de envios).
type GetResponse = {
  settings: ClicksignSettings
  premium?: boolean
  usage?: DocumentUsage | null
}

export function useSettings() {
  const { t } = useTranslation('clicksign/common')
  const [settings, setSettings] = useState<ClicksignSettings | null>(null)
  const [premium, setPremium] = useState<boolean | null>(null)
  const [usage, setUsage] = useState<DocumentUsage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    ;(
      axiosClicksign().get(
        '/clicksign/settings',
      ) as unknown as Promise<GetResponse>
    )
      .then(res => {
        if (!active) return
        setSettings(res.settings ?? null)
        setPremium(res.premium ?? true)
        setUsage(res.usage ?? null)
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : t('loadError'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [t])

  const save = useCallback(async (patch: Partial<ClicksignSettings>) => {
    const res = (await axiosClicksign().patch(
      '/clicksign/settings',
      patch,
    )) as unknown as GetResponse
    setSettings(res.settings ?? null)
    return res.settings
  }, [])

  return { settings, premium, usage, loading, error, save }
}
