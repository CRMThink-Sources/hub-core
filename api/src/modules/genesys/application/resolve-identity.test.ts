import { describe, expect, it, vi } from 'vitest'
import { resolveIdentity } from './resolve-identity'
import type {
  IdentityEntry,
  IdentityIndexRepository,
} from '../domain/repositories/identity.repository'

const CPF = '12345678901'

function entry(over: Partial<IdentityEntry> = {}): IdentityEntry {
  return {
    docNormalized: CPF,
    docType: 'CPF',
    entityTypeId: 3,
    entityId: '10',
    displayName: 'Maria Oliveira',
    source: 'requisite:1:RQ_INN',
    ...over,
  }
}

function makeIndex(matches: IdentityEntry[]): IdentityIndexRepository {
  return {
    findByDocument: vi.fn(() => Promise.resolve(matches)),
    findByEntity: vi.fn(() => Promise.resolve([])),
    upsertMany: vi.fn(() => Promise.resolve(0)),
    countByAppId: vi.fn(() => Promise.resolve(matches.length)),
    deleteNotSeenSince: vi.fn(() => Promise.resolve(0)),
  }
}

describe('resolveIdentity', () => {
  it('acha pelo documento com máscara', async () => {
    const result = await resolveIdentity(
      makeIndex([entry()]),
      'app-1',
      '123.456.789-01',
    )

    expect(result).toMatchObject({
      found: true,
      entityTypeId: 3,
      entityId: '10',
      matchStrategy: 'document',
    })
  })

  it('prefere contato quando o mesmo CPF também está num lead', async () => {
    const result = await resolveIdentity(
      makeIndex([
        entry({ entityTypeId: 1, entityId: '99' }),
        entry({ entityTypeId: 3, entityId: '10' }),
      ]),
      'app-1',
      CPF,
    )

    expect(result.entityTypeId).toBe(3)
    expect(result.entityId).toBe('10')
  })

  // Dois contatos com o mesmo CPF: escolher um põe a conversa no card errado.
  it('não escolhe quando há empate no mesmo tipo de entidade', async () => {
    const result = await resolveIdentity(
      makeIndex([entry({ entityId: '10' }), entry({ entityId: '11' })]),
      'app-1',
      CPF,
    )

    expect(result.found).toBe(false)
    expect(result.ambiguous).toBe(true)
  })

  it('devolve não encontrado para documento com tamanho inválido', async () => {
    const index = makeIndex([entry()])
    const findByDocument = vi.spyOn(index, 'findByDocument')

    const result = await resolveIdentity(index, 'app-1', '123')

    expect(result.found).toBe(false)
    expect(findByDocument).not.toHaveBeenCalled()
  })

  it('devolve não encontrado quando o índice está vazio', async () => {
    const result = await resolveIdentity(makeIndex([]), 'app-1', CPF)

    expect(result).toMatchObject({ found: false, matchStrategy: 'none' })
  })
})
