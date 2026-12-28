import { useEffect, useState } from 'react'
import { useLineApi } from '@/app/hooks/use-line-api'

/** A aba Ligações só existe onde o ambiente já libera o recurso. */
export function useCallsAvailable(itemId: string, enabled: boolean): boolean {
  const api = useLineApi(itemId)
  const [available, setAvailable] = useState(false)

  useEffect(() => {
    if (!enabled) return
    // Sem a resposta, a aba só não aparece; as outras têm o próprio erro.
    void api
      .getSettings()
      .then(data => setAvailable(data.callsAvailable === true))
      .catch(() => undefined)
  }, [api, enabled])

  return enabled && available
}
