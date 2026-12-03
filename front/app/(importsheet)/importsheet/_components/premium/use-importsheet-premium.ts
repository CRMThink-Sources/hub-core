'use client'

import { useEffect, useState } from 'react'
import { axiosImportsheet } from '@/infra/client/axios-importsheet'

type PremiumResponse = { premium: boolean; freeImportLimit: number }

/**
 * Plano Premium do portal. `premium` fica `null` enquanto carrega ou se a consulta
 * falhar: a tela não trava nada sem saber, e a API recusa o que não pode.
 */
export function useImportsheetPremium() {
  const [data, setData] = useState<PremiumResponse | null>(null)

  useEffect(() => {
    let active = true
    axiosImportsheet()
      .get('/importsheet/premium')
      .then(res => {
        if (active) setData(res as unknown as PremiumResponse)
      })
      .catch(() => {
        // Sem a resposta segue destravado; a API continua sendo a regra.
      })
    return () => {
      active = false
    }
  }, [])

  return {
    premium: data?.premium ?? null,
    locked: data?.premium === false,
    freeImportLimit: data?.freeImportLimit ?? null,
  }
}
