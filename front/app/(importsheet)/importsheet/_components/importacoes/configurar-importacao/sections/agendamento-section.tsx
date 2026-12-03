import { useTranslation } from 'react-i18next'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import type { ScheduleType } from '../../../types'
import { SCHEDULE_OPTIONS, WEEKDAYS } from '../constants'
import { PremiumBadge } from '../../../premium/premium-ui'

type Props = {
  scheduleManual: boolean
  setScheduleManual: (value: boolean) => void
  scheduleType: ScheduleType
  setScheduleType: (value: ScheduleType) => void
  everyHours: number
  setEveryHours: (value: number) => void
  weekdays: number[]
  toggleWeekday: (day: number) => void
  locked?: boolean
}

export function AgendamentoSection({
  scheduleManual,
  setScheduleManual,
  scheduleType,
  setScheduleType,
  everyHours,
  setEveryHours,
  weekdays,
  toggleWeekday,
  locked = false,
}: Props) {
  const { t } = useTranslation('importsheet/configurar-importacao')
  const { t: tPremium } = useTranslation('importsheet/premium')
  const autoDisabled = scheduleManual || locked
  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
      <span className="flex items-center gap-2 text-sm font-medium text-foreground">
        {t('agendamento.titulo')}
        <PremiumBadge />
      </span>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <Label>{t('agendamento.frequencia')}</Label>
          <Select
            value={scheduleType}
            disabled={autoDisabled}
            onValueChange={(v: string | null) =>
              setScheduleType((v ?? 'hours') as ScheduleType)
            }
          >
            <SelectTrigger>
              <SelectValue>
                {(value: string) =>
                  SCHEDULE_OPTIONS.find(o => o.value === value)
                    ? t(`frequencia.${value}`)
                    : value
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {SCHEDULE_OPTIONS.map(o => (
                <SelectItem key={o.value} value={o.value}>
                  {t(`frequencia.${o.value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {scheduleType === 'hours' ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="schedule-hours">
              {t('agendamento.aCadaHoras')}
            </Label>
            <Input
              id="schedule-hours"
              type="number"
              min={1}
              max={23}
              disabled={autoDisabled}
              value={everyHours}
              onChange={e =>
                setEveryHours(
                  Math.min(23, Math.max(1, Number(e.target.value) || 1)),
                )
              }
            />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Label>{t('agendamento.diasSemana')}</Label>
            <div
              className={`flex flex-wrap gap-1.5 ${
                autoDisabled ? 'pointer-events-none opacity-50' : ''
              }`}
            >
              {WEEKDAYS.map(d => {
                const on = weekdays.includes(d.value)
                return (
                  <button
                    key={d.value}
                    type="button"
                    disabled={autoDisabled}
                    onClick={() => toggleWeekday(d.value)}
                    className={`h-9 w-11 cursor-pointer rounded-md border text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                      on
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border text-foreground hover:bg-accent'
                    }`}
                  >
                    {t(`weekdays.${d.value}`)}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      <label className="flex w-fit cursor-pointer items-center gap-2">
        <Switch
          checked={scheduleManual}
          onCheckedChange={setScheduleManual}
          // Sem Premium dá para passar para manual, não para voltar ao automático.
          disabled={locked && scheduleManual}
        />
        <span className="text-sm text-foreground">
          {t('agendamento.manual')}
        </span>
      </label>
      {locked ? (
        <p className="text-xs text-muted-foreground">
          {tPremium('agendamento')}
        </p>
      ) : (
        scheduleManual && (
          <p className="text-xs text-muted-foreground">
            {t('agendamento.manualDica')}
          </p>
        )
      )}
    </div>
  )
}
