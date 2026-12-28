import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { isPlaceholderDocument, normalizeDocument } from '../domain/document'
import type {
  IdentityEntry,
  IdentityIndexRepository,
  IdentitySource,
} from '../domain/repositories/identity.repository'

export type IndexIdentitiesResult = {
  scanned: number
  indexed: number
  skipped: number
  /** Documento corrigido, apagado ou de fonte removida desde a última varredura. */
  removed: number
}

/** Teto de página das listas do CRM. */
const PAGE_SIZE = 50

/** Entidade REST por `entityTypeId` de `crm.enum.ownertype`. */
const ENTITY_BY_TYPE_ID: Record<number, string> = {
  1: 'lead',
  3: 'contact',
  4: 'company',
}

type Row = Record<string, unknown> & {
  ID?: string | number
  ENTITY_TYPE_ID?: string | number
  ENTITY_ID?: string | number
  TITLE?: string
  NAME?: string
  LAST_NAME?: string
  RQ_NAME?: string
  RQ_COMPANY_NAME?: string
  RQ_FIRST_NAME?: string
  RQ_LAST_NAME?: string
}

/**
 * Varre o portal e preenche o índice, por fonte configurada.
 *
 * Paginado em lotes de 50 porque a base do cliente pode ter centenas de milhares
 * de registros contra um rate limit de ~2 req/s. Só uma varredura completa poda
 * o que ela não viu: parar no meio apagaria documentos válidos.
 */
export async function indexIdentities(
  deps: { client: BitrixMethodCaller; index: IdentityIndexRepository },
  appId: string,
  sources: IdentitySource[],
): Promise<IndexIdentitiesResult> {
  const result: IndexIdentitiesResult = {
    scanned: 0,
    indexed: 0,
    skipped: 0,
    removed: 0,
  }
  const seenAt = new Date()

  for (const source of sources) {
    let afterId = 0

    for (;;) {
      const page = await listPage(deps.client, source, afterId)
      if (page.length === 0) break

      result.scanned += page.length

      const entries = page
        .map(row => toEntry(row, source))
        .filter((entry): entry is IdentityEntry => entry !== null)

      result.skipped += page.length - entries.length

      if (entries.length > 0) {
        result.indexed += await deps.index.upsertMany(appId, entries, seenAt)
      }

      if (page.length < PAGE_SIZE) break
      const lastId = Number(page[page.length - 1]?.ID)
      // Sem ID crescente a próxima página repetiria esta para sempre.
      if (!Number.isFinite(lastId) || lastId <= afterId) {
        throw new Error(`Paginação sem ID crescente em ${sourceLabel(source)}`)
      }
      afterId = lastId
    }
  }

  result.removed = await deps.index.deleteNotSeenSince(appId, seenAt)

  return result
}

/**
 * Paginação por ID (`>ID` + `start: -1`), não por posição: registro criado ou
 * apagado no meio da varredura desloca o offset, um registro some da leitura e
 * a poda o apagaria do índice. De quebra, `start: -1` dispensa a contagem total.
 */
function listPage(
  client: BitrixMethodCaller,
  source: IdentitySource,
  afterId: number,
): Promise<Row[]> {
  return source.kind === 'REQUISITE'
    ? listRequisites(client, source, afterId)
    : listEntities(client, source, afterId)
}

const byIdAfter = (afterId: number) => ({
  order: { ID: 'ASC' },
  start: -1,
  afterFilter: { '>ID': afterId },
})

async function listRequisites(
  client: BitrixMethodCaller,
  source: IdentitySource,
  afterId: number,
): Promise<Row[]> {
  const { order, start, afterFilter } = byIdAfter(afterId)

  return unwrap(
    await client.callMethod('crm.requisite.list', {
      filter: {
        ...(source.presetId ? { PRESET_ID: source.presetId } : {}),
        ...afterFilter,
      },
      order,
      select: [
        'ID',
        'ENTITY_TYPE_ID',
        'ENTITY_ID',
        'RQ_NAME',
        'RQ_COMPANY_NAME',
        'RQ_FIRST_NAME',
        'RQ_LAST_NAME',
        source.fieldCode,
      ],
      start,
    }),
  )
}

/**
 * `!campo: ''` traz só quem tem documento preenchido.
 *
 * Não é otimização: num portal de 80 mil contatos com 1.000 CPFs, varrer tudo
 * seriam 1.600 requisições contra 20 — e o rate limit é por portal.
 */
async function listEntities(
  client: BitrixMethodCaller,
  source: IdentitySource,
  afterId: number,
): Promise<Row[]> {
  const entity = ENTITY_BY_TYPE_ID[source.entityTypeId ?? 0]
  if (!entity) return []
  const { order, start, afterFilter } = byIdAfter(afterId)

  return unwrap(
    await client.callMethod(`crm.${entity}.list`, {
      filter: { [`!${source.fieldCode}`]: '', ...afterFilter },
      order,
      select: ['ID', 'TITLE', 'NAME', 'LAST_NAME', source.fieldCode],
      start,
    }),
  )
}

function unwrap(res: unknown): Row[] {
  if (Array.isArray(res)) return res as Row[]
  return (res as { result?: Row[] })?.result ?? []
}

function toEntry(row: Row, source: IdentitySource): IdentityEntry | null {
  const raw = row[source.fieldCode]
  if (typeof raw !== 'string' && typeof raw !== 'number') return null

  const document = normalizeDocument(String(raw))
  if (!document || isPlaceholderDocument(document.value)) return null

  const entityTypeId =
    source.kind === 'REQUISITE'
      ? Number(row.ENTITY_TYPE_ID)
      : (source.entityTypeId ?? 0)

  const entityId = String(
    (source.kind === 'REQUISITE' ? row.ENTITY_ID : row.ID) ?? '',
  )

  if (!entityTypeId || !entityId) return null

  return {
    docNormalized: document.value,
    docType: document.type,
    entityTypeId,
    entityId,
    // VARCHAR(191) no MySQL: nome maior derrubaria o lote inteiro.
    displayName: displayNameOf(row, source).slice(0, DISPLAY_NAME_MAX),
    source: sourceLabel(source),
  }
}

/**
 * `||` e não `??`: o Bitrix devolve `''` nos campos vazios. O `NAME` do
 * requisito é o rótulo do modelo ("Pessoa Física"), nunca o nome do cliente.
 */
const DISPLAY_NAME_MAX = 191

function displayNameOf(row: Row, source: IdentitySource): string {
  const join = (...parts: (string | undefined)[]) =>
    parts.filter(Boolean).join(' ').trim()

  if (source.kind === 'REQUISITE') {
    return (
      row.RQ_COMPANY_NAME ||
      row.RQ_NAME ||
      join(row.RQ_FIRST_NAME, row.RQ_LAST_NAME)
    )
  }

  return join(row.NAME, row.LAST_NAME) || row.TITLE || ''
}

function sourceLabel(source: IdentitySource): string {
  return source.kind === 'REQUISITE'
    ? `requisite:${source.presetId ?? '*'}:${source.fieldCode}`
    : `userfield:${source.entityTypeId}:${source.fieldCode}`
}
