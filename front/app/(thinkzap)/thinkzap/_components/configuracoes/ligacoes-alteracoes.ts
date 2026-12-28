import type { LineSettingsToggles } from '@/app/hooks/use-line-api'

export type LigacoesEditaveis = Pick<
  LineSettingsToggles,
  'callsEnabled' | 'callAgentUserIds' | 'callRecordingEnabled'
>

/** Um por campo, como nas outras abas com barra de salvamento. */
export function contarAlteracoesLigacoes(
  inicial: LigacoesEditaveis,
  atual: LigacoesEditaveis,
): number {
  const lista = (ids: string[]) => [...ids].sort().join(',')

  return (
    Number(inicial.callsEnabled !== atual.callsEnabled) +
    Number(inicial.callRecordingEnabled !== atual.callRecordingEnabled) +
    Number(lista(inicial.callAgentUserIds) !== lista(atual.callAgentUserIds))
  )
}

/** A api recusa ligações ativadas sem atendente: a tela nem deixa salvar. */
export function ligacoesValidas(valor: LigacoesEditaveis): boolean {
  return !valor.callsEnabled || valor.callAgentUserIds.length > 0
}
