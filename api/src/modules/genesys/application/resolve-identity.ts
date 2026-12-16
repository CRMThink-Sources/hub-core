import { compareByPrecedence, normalizeDocument } from '../domain/document'
import type {
  IdentityEntry,
  IdentityIndexRepository,
} from '../domain/repositories/identity.repository'

export type ResolvedIdentity = {
  found: boolean
  entityTypeId: number | null
  entityId: string | null
  displayName: string | null
  matchStrategy: 'document' | 'none'
  /** `true` quando o documento cai em mais de uma entidade do mesmo tipo. */
  ambiguous: boolean
}

const NOT_FOUND: ResolvedIdentity = {
  found: false,
  entityTypeId: null,
  entityId: null,
  displayName: null,
  matchStrategy: 'none',
  ambiguous: false,
}

/**
 * Documento -> entidade do CRM, lendo só o índice local.
 *
 * Empate **dentro do mesmo tipo** não escolhe o primeiro: dois contatos com o mesmo
 * CPF é cadastro duplicado, e adivinhar coloca a conversa no card errado — que é
 * vazamento de dado, não duplicata.
 */
export async function resolveIdentity(
  index: IdentityIndexRepository,
  appId: string,
  rawDocument: string,
): Promise<ResolvedIdentity> {
  const document = normalizeDocument(rawDocument)
  if (!document) return NOT_FOUND

  const matches = await index.findByDocument(appId, document.value)
  if (matches.length === 0) return NOT_FOUND

  const [best] = [...matches].sort((a, b) =>
    compareByPrecedence(a.entityTypeId, b.entityTypeId),
  )
  if (!best) return NOT_FOUND

  const sameType = matches.filter(m => m.entityTypeId === best.entityTypeId)

  if (sameType.length > 1) {
    return { ...NOT_FOUND, ambiguous: true }
  }

  return toResolved(best)
}

function toResolved(entry: IdentityEntry): ResolvedIdentity {
  return {
    found: true,
    entityTypeId: entry.entityTypeId,
    entityId: entry.entityId,
    displayName: entry.displayName,
    matchStrategy: 'document',
    ambiguous: false,
  }
}
