import type {
  ImportConfig,
  ImportScheduleMode,
  ImportSheetImport,
} from '../entities/import'

export type CreateImportSheetImportParams = {
  appId: string
  title: string
  config: ImportConfig
  startRow: number
  scheduleMode: ImportScheduleMode
  everyHours: number | null
  weekdays: number[] | null
  nextRunAt: Date | null
}

// `startRow` é editável: o campo "Importar a partir da linha" do front pré-carrega
// o valor atual (cursor) e reenvia. Regravar igual = no-op; o usuário só muda quando
// quer reposicionar a linha inicial. (Editar durante um run ativo pode rebobinar o
// cursor para o valor carregado no form — aceito; a edição normal é em import pausado.)
export type UpdateImportSheetImportParams = Omit<
  CreateImportSheetImportParams,
  'appId'
>

/** Estado gravado após uma execução do worker. */
export type MarkRunResultParams = {
  startRow: number
  lastRunAt: Date
  lastRunStatus: string
  lastError: string | null
  nextRunAt: Date | null
  enabled?: boolean
}

export interface ImportSheetImportRepository {
  create(params: CreateImportSheetImportParams): Promise<ImportSheetImport>
  list(appId: string): Promise<ImportSheetImport[]>
  findById(id: number, appId: string): Promise<ImportSheetImport | null>
  /** Sem escopo de appId — uso interno do worker (fora do contexto HTTP). */
  findByIdAny(id: number): Promise<ImportSheetImport | null>
  /** Importações agendadas vencidas: enabled && nextRunAt != null && nextRunAt <= now. */
  findDue(now: Date): Promise<ImportSheetImport[]>
  /** Imports presas em `running` com `lastRunAt < olderThan` — órfãs de crash. */
  findStaleRunning(olderThan: Date): Promise<ImportSheetImport[]>
  update(
    id: number,
    appId: string,
    params: UpdateImportSheetImportParams,
  ): Promise<ImportSheetImport | null>
  /** Ativa/pausa a importação (escopo por appId). Pausada = fora do poller + run manual no-op. */
  setEnabled(
    id: number,
    appId: string,
    enabled: boolean,
  ): Promise<ImportSheetImport | null>
  /** Atualiza só o título da aba no config (uso do worker quando a aba é renomeada). */
  updateTabTitle(id: number, title: string): Promise<void>
  markRunResult(id: number, params: MarkRunResultParams): Promise<void>
  /** Só move o próximo disparo, sem tocar no resultado do último run. */
  postponeRun(id: number, nextRunAt: Date | null): Promise<void>
  count(appId: string): Promise<number>
  delete(id: number, appId: string): Promise<boolean>
}
