'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Switch } from '@/components/ui/switch'
import { useLineApi, type LineEntitlement } from '@/app/hooks/use-line-api'
import { extractLineBlocked } from '@/app/hooks/extract-line-blocked'
import { extractThinkzapError } from '@/app/hooks/extract-thinkzap-error'
import { ConfigCard } from './config-card'
import {
  contarAlteracoesLigacoes,
  ligacoesValidas,
  type LigacoesEditaveis,
} from './ligacoes-alteracoes'
import { LigacoesAtendentes } from './ligacoes-atendentes'
import { LigacoesDestaque } from './ligacoes-destaque'
import { LinhaBloqueadaAviso } from './linha-bloqueada-aviso'
import { SaveChangesBar } from './save-changes-bar'

type Props = {
  itemId: string
  onDirtyChange?: (dirty: boolean) => void
}

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready'
      entitlement: LineEntitlement
      atual: LigacoesEditaveis
      inicial: LigacoesEditaveis
    }

const PASSOS = ['numeroSaida', 'ligar', 'microfone', 'receber'] as const

export function LigacoesTab({ itemId, onDirtyChange }: Props) {
  const { t } = useTranslation('thinkzap/configuracoes/ligacoes')
  const api = useLineApi(itemId)
  const [state, setState] = useState<State>({ status: 'loading' })
  const [salvando, setSalvando] = useState(false)

  const load = useCallback(async () => {
    try {
      const data = await api.getSettings()
      const valor = {
        callsEnabled: data.settings.callsEnabled,
        callAgentUserIds: data.settings.callAgentUserIds,
        callRecordingEnabled: data.settings.callRecordingEnabled,
      }
      setState({
        status: 'ready',
        entitlement: data.entitlement,
        atual: valor,
        inicial: valor,
      })
    } catch (err: unknown) {
      setState({
        status: 'error',
        message: extractThinkzapError(err, t('erroLeitura')),
      })
    }
  }, [api, t])

  useEffect(() => {
    void load()
  }, [load])

  const dirtyCount =
    state.status === 'ready'
      ? contarAlteracoesLigacoes(state.inicial, state.atual)
      : 0
  const dirty = dirtyCount > 0

  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])

  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange])

  useEffect(() => {
    if (!dirty) return
    const avisar = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', avisar)
    return () => window.removeEventListener('beforeunload', avisar)
  }, [dirty])

  if (state.status !== 'ready') {
    return (
      <ConfigCard title={t('titulo')}>
        <p className="text-sm text-muted-foreground">
          {state.status === 'loading' ? t('carregando') : state.message}
        </p>
      </ConfigCard>
    )
  }

  const bloqueada = state.entitlement !== 'active'
  const { atual } = state

  function editar(patch: Partial<LigacoesEditaveis>) {
    setState(prev =>
      prev.status === 'ready'
        ? { ...prev, atual: { ...prev.atual, ...patch } }
        : prev,
    )
  }

  async function salvar() {
    setSalvando(true)
    try {
      await api.updateSettings({ settings: atual })
      setState(prev =>
        prev.status === 'ready' ? { ...prev, inicial: atual } : prev,
      )
      toast.success(t('salvo'))
    } catch (err: unknown) {
      const bloqueio = extractLineBlocked(err)
      if (bloqueio !== null) {
        setState(prev =>
          prev.status === 'ready' ? { ...prev, entitlement: bloqueio } : prev,
        )
      }
      // O que foi escolhido fica na tela: nada é revertido em falha.
      toast.error(extractThinkzapError(err, t('erroSalvar')))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {bloqueada && (
        <LinhaBloqueadaAviso
          entitlement={state.entitlement as Exclude<LineEntitlement, 'active'>}
          namespace="thinkzap/configuracoes/ajustes"
        />
      )}

      <LigacoesDestaque
        ligacoes={atual}
        disabled={bloqueada || salvando}
        onChange={callsEnabled => editar({ callsEnabled })}
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          <LigacoesAtendentes
            ids={atual.callAgentUserIds}
            onChange={callAgentUserIds => editar({ callAgentUserIds })}
            disabled={bloqueada || salvando}
          />
        </div>

        <aside className="flex min-w-0 flex-col gap-6">
          {atual.callsEnabled && (
            <ConfigCard
              title={t('gravar')}
              description={t('gravarHint')}
              action={
                <Switch
                  aria-label={t('gravar')}
                  checked={atual.callRecordingEnabled}
                  disabled={bloqueada || salvando}
                  onCheckedChange={callRecordingEnabled =>
                    editar({ callRecordingEnabled })
                  }
                />
              }
            >
              <p className="rounded-lg bg-status-warning-soft p-3 text-sm text-status-warning-ink">
                {t('gravarAviso')}
              </p>
            </ConfigCard>
          )}

          <ConfigCard title={t('comoUsar')}>
            <ol className="flex flex-col gap-3 text-sm text-muted-foreground">
              {PASSOS.map(passo => (
                <li key={passo}>
                  <strong className="font-semibold text-foreground">
                    {t(`passos.${passo}.titulo`)}.
                  </strong>{' '}
                  {t(`passos.${passo}.texto`)}
                </li>
              ))}
            </ol>
          </ConfigCard>
        </aside>
      </div>

      <SaveChangesBar
        dirtyCount={dirtyCount}
        saving={salvando}
        canSave={dirty && !bloqueada && ligacoesValidas(atual)}
        onSave={() => void salvar()}
        onDiscard={() => editar(state.inicial)}
      />
    </div>
  )
}
