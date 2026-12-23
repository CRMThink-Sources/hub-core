import { describe, expect, it } from 'vitest'
import {
  contarAlteracoesLigacoes,
  ligacoesValidas,
} from './ligacoes-alteracoes'

const base = { callsEnabled: true, callAgentUserIds: ['7', '8'] }

describe('contarAlteracoesLigacoes', () => {
  it('ordem dos atendentes não é alteração', () => {
    expect(
      contarAlteracoesLigacoes(base, {
        ...base,
        callAgentUserIds: ['8', '7'],
      }),
    ).toBe(0)
  })

  it('conta a chave e a lista', () => {
    expect(
      contarAlteracoesLigacoes(base, {
        callsEnabled: false,
        callAgentUserIds: ['7'],
      }),
    ).toBe(2)
  })
})

describe('ligacoesValidas', () => {
  it('ativada exige atendente', () => {
    expect(ligacoesValidas({ callsEnabled: true, callAgentUserIds: [] })).toBe(
      false,
    )
  })

  it('desativada aceita lista vazia', () => {
    expect(ligacoesValidas({ callsEnabled: false, callAgentUserIds: [] })).toBe(
      true,
    )
  })
})
