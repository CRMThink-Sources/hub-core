'use client'

import { useTranslation } from 'react-i18next'
import { Switch } from '@/components/ui/switch'
import { ligacoesValidas, type LigacoesEditaveis } from './ligacoes-alteracoes'

type Props = {
  ligacoes: LigacoesEditaveis
  disabled: boolean
  onChange: (callsEnabled: boolean) => void
}

/** Faixa do topo: o estado da linha é a primeira coisa que se procura na aba. */
export function LigacoesDestaque({ ligacoes, disabled, onChange }: Props) {
  const { t } = useTranslation('thinkzap/configuracoes/ligacoes')
  const { callsEnabled, callAgentUserIds } = ligacoes

  return (
    <section
      className={`flex items-center justify-between gap-5 rounded-2xl px-6 py-6 ${
        callsEnabled
          ? // `primary` é claro demais para texto branco pequeno.
            'bg-accent-foreground text-white'
          : 'border border-border bg-muted text-foreground'
      }`}
    >
      <div className="min-w-0">
        <h2 className="text-xl font-bold">
          {t(callsEnabled ? 'destaque.ativas' : 'destaque.desativadas')}
        </h2>
        <p className="mt-1 text-sm" aria-live="polite">
          {!ligacoesValidas(ligacoes)
            ? t('atendenteObrigatorio')
            : callsEnabled
              ? `${t('destaque.resumo', { count: callAgentUserIds.length })} ${t('desativarHint')}`
              : t('ativarHint')}
        </p>
      </div>
      <div className="shrink-0 rounded-full bg-white p-2">
        <Switch
          aria-label={t('ativar')}
          checked={callsEnabled}
          disabled={disabled}
          onCheckedChange={onChange}
        />
      </div>
    </section>
  )
}
