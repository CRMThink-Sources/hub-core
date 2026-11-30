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
import type { CampaignFilters } from '../../_lib/campaign-filters'
import {
  SEND_PERIOD_PRESETS,
  type SendPeriodPreset,
} from '../../_lib/send-filters'
import type { CampaignListResponse } from '../../_lib/thinkzap-campaigns-client'
import {
  isValidCustomRange,
  localDayDaysAgo,
  toLocalDay,
} from '../envios/envios-view'
import {
  clearedCampaignFilters,
  hasActiveCampaignFilters,
  withCampaignFilterChange,
} from './campanhas-view'

const ALL = 'all'
const CUSTOM = 'custom'

type Props = {
  filters: CampaignFilters
  /**
   * Recebe a função que monta o novo estado a partir dos filtros ATUAIS da URL (não do
   * último render): duas mudanças rápidas não se sobrescrevem.
   */
  onChange: (update: (current: CampaignFilters) => CampaignFilters) => void
  lines: CampaignListResponse['lines']
  /** Prazo do histórico, para limitar o calendário; `undefined` antes da 1ª resposta. */
  retentionDays: number | undefined
}

export function CampaignFilterBar({
  filters,
  onChange,
  lines,
  retentionDays,
}: Props) {
  const { t } = useTranslation('thinkzap/campanhas')
  const id = useId()
  const periodId = `${id}-period`
  const fromId = `${id}-from`
  const toId = `${id}-to`
  const lineId = `${id}-line`
  const rangeErrorId = `${id}-range-error`

  const { period } = filters

  // Rascunho do intervalo: um dia digitado pela metade ou um início depois do fim não
  // vai para a URL (a leitura o descartaria e a tela voltaria para 30 dias sem o
  // usuário entender por quê).
  const [rangeDraft, setRangeDraft] = useState(() =>
    period.kind === 'custom' ? { from: period.from, to: period.to } : null,
  )
  useEffect(() => {
    setRangeDraft(
      period.kind === 'custom' ? { from: period.from, to: period.to } : null,
    )
  }, [period])

  const today = toLocalDay(new Date())
  const earliest = localDayDaysAgo(new Date(), retentionDays ?? 90)
  const rangeInvalid =
    rangeDraft !== null && !isValidCustomRange(rangeDraft.from, rangeDraft.to)

  function changePeriod(value: string | null) {
    if (value === CUSTOM) {
      // Começa do período que estava na tela, para a troca não mudar a lista.
      const days = period.kind === 'preset' ? period.days : 30
      onChange(current =>
        withCampaignFilterChange(current, {
          period: {
            kind: 'custom',
            from: localDayDaysAgo(new Date(), days),
            to: today,
          },
        }),
      )
      return
    }
    const days = SEND_PERIOD_PRESETS.find(p => String(p) === value)
    if (days) {
      onChange(current =>
        withCampaignFilterChange(current, {
          period: { kind: 'preset', days },
        }),
      )
    }
  }

  function changeRange(patch: { from?: string; to?: string }) {
    if (!rangeDraft) return
    const next = { ...rangeDraft, ...patch }
    setRangeDraft(next)
    if (isValidCustomRange(next.from, next.to)) {
      onChange(current =>
        withCampaignFilterChange(current, {
          period: { kind: 'custom', from: next.from, to: next.to },
        }),
      )
    }
  }

  const lineName = (value: string) =>
    lines.find(line => line.id === value)?.name ?? value

  return (
    <form
      role="search"
      aria-label={t('filters.ariaLabel')}
      className="flex flex-wrap items-end gap-4"
      onSubmit={event => event.preventDefault()}
    >
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor={periodId}>{t('filters.period')}</FieldLabel>
        <Select
          value={period.kind === 'custom' ? CUSTOM : String(period.days)}
          onValueChange={(value: string | null) => changePeriod(value)}
        >
          <SelectTrigger id={periodId} className="w-44">
            <SelectValue>
              {(value: string) =>
                value === CUSTOM
                  ? t('filters.periodCustom')
                  : t('filters.periodLast', { days: value })
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {SEND_PERIOD_PRESETS.map((days: SendPeriodPreset) => (
              <SelectItem key={days} value={String(days)}>
                {t('filters.periodLast', { days })}
              </SelectItem>
            ))}
            <SelectItem value={CUSTOM}>{t('filters.periodCustom')}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {rangeDraft && (
        <>
          <div className="flex flex-col gap-1.5">
            <FieldLabel htmlFor={fromId}>{t('filters.from')}</FieldLabel>
            <Input
              id={fromId}
              type="date"
              className="w-40"
              min={earliest}
              max={today}
              value={rangeDraft.from}
              aria-invalid={rangeInvalid || undefined}
              aria-describedby={rangeInvalid ? rangeErrorId : undefined}
              onChange={event => changeRange({ from: event.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <FieldLabel htmlFor={toId}>{t('filters.to')}</FieldLabel>
            <Input
              id={toId}
              type="date"
              className="w-40"
              min={earliest}
              max={today}
              value={rangeDraft.to}
              aria-invalid={rangeInvalid || undefined}
              aria-describedby={rangeInvalid ? rangeErrorId : undefined}
              onChange={event => changeRange({ to: event.target.value })}
            />
          </div>
        </>
      )}

      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor={lineId}>{t('filters.line')}</FieldLabel>
        <Select
          value={filters.lineId ?? ALL}
          onValueChange={(value: string | null) =>
            onChange(current =>
              withCampaignFilterChange(current, {
                lineId: value && value !== ALL ? value : null,
              }),
            )
          }
        >
          <SelectTrigger id={lineId} className="w-52">
            <SelectValue>
              {(value: string) =>
                value === ALL ? t('filters.allLines') : lineName(value)
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t('filters.allLines')}</SelectItem>
            {lines.map(line => (
              <SelectItem key={line.id} value={line.id}>
                {line.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {hasActiveCampaignFilters(filters) && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => onChange(() => clearedCampaignFilters())}
        >
          <XIcon className="size-4" aria-hidden />
          {t('filters.clear')}
        </Button>
      )}

      {rangeInvalid && (
        <p
          id={rangeErrorId}
          role="alert"
          className="basis-full text-xs text-destructive"
        >
          {t('filters.invalidRange')}
        </p>
      )}
    </form>
  )
}
