'use client'

import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  CAMPAIGN_RECIPIENT_STATUSES,
  type CampaignRecipientFilters,
} from '../../_lib/campaign-filters'
import { sendStatusView } from '../../_lib/send-status'
import { destinationDigits } from '../envios/envios-view'
import {
  clearedRecipientFilters,
  hasActiveRecipientFilters,
  withRecipientFilterChange,
} from './campanhas-view'

/**
 * Espera do campo de telefone: cada tecla não vira uma consulta (e uma entrada no
 * histórico do navegador); 400 ms é o intervalo de quem para de digitar.
 */
const DESTINATION_DEBOUNCE_MS = 400
const ALL = 'all'

type Props = {
  filters: CampaignRecipientFilters
  /** Recebe a função que monta o novo estado a partir dos filtros ATUAIS da URL. */
  onChange: (
    update: (current: CampaignRecipientFilters) => CampaignRecipientFilters,
  ) => void
}

export function CampaignRecipientFilterBar({ filters, onChange }: Props) {
  const { t } = useTranslation('thinkzap/campanhas')
  // Os rótulos dos estados são os da aba Envios (mesmo selo, mesma frase).
  const { t: tStatus } = useTranslation('thinkzap/envios')
  const id = useId()
  const statusId = `${id}-status`
  const destinationId = `${id}-destination`
  const hintId = `${id}-destination-hint`

  // O campo mantém o que o usuário digitou (máscara, "+"), mas só os dígitos vão para a
  // URL e para a API; sincroniza quando a URL muda por fora (voltar, limpar filtros).
  const [draft, setDraft] = useState(filters.destination ?? '')
  useEffect(() => {
    setDraft(current =>
      destinationDigits(current) === filters.destination
        ? current
        : (filters.destination ?? ''),
    )
  }, [filters.destination])
  useEffect(() => {
    const next = destinationDigits(draft)
    if (next === filters.destination) return
    const timer = setTimeout(() => {
      onChange(current =>
        withRecipientFilterChange(current, { destination: next }),
      )
    }, DESTINATION_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [draft, filters.destination, onChange])

  const noDigits = draft.trim() !== '' && destinationDigits(draft) === null

  return (
    <form
      role="search"
      aria-label={t('recipients.filters.ariaLabel')}
      className="flex flex-wrap items-end gap-4"
      onSubmit={event => event.preventDefault()}
    >
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor={statusId}>
          {t('recipients.filters.status')}
        </FieldLabel>
        <Select
          value={filters.status ?? ALL}
          onValueChange={(value: string | null) => {
            const status =
              CAMPAIGN_RECIPIENT_STATUSES.find(s => s === value) ?? null
            onChange(current => withRecipientFilterChange(current, { status }))
          }}
        >
          <SelectTrigger id={statusId} className="w-52">
            <SelectValue>
              {(value: string) =>
                value === ALL
                  ? t('recipients.filters.allStatuses')
                  : tStatus(sendStatusView(value).labelKey)
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>
              {t('recipients.filters.allStatuses')}
            </SelectItem>
            {CAMPAIGN_RECIPIENT_STATUSES.map(status => (
              <SelectItem key={status} value={status}>
                {tStatus(sendStatusView(status).labelKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor={destinationId}>
          {t('recipients.filters.destination')}
        </FieldLabel>
        <Input
          id={destinationId}
          type="search"
          inputMode="tel"
          autoComplete="off"
          maxLength={40}
          className="w-52"
          placeholder={t('recipients.filters.destinationPlaceholder')}
          aria-describedby={hintId}
          value={draft}
          onChange={event => setDraft(event.target.value)}
        />
        <span
          id={hintId}
          className={noDigits ? 'text-xs text-destructive' : 'sr-only'}
        >
          {noDigits
            ? t('recipients.filters.destinationNoDigits')
            : t('recipients.filters.destinationHint')}
        </span>
      </div>

      {hasActiveRecipientFilters(filters) && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => onChange(() => clearedRecipientFilters())}
        >
          <XIcon className="size-4" aria-hidden />
          {t('recipients.filters.clear')}
        </Button>
      )}
    </form>
  )
}
