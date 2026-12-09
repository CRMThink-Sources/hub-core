import { describe, expect, it } from 'vitest'
import {
  bodyVariableKeys,
  namedVariablesWithoutExample,
  parameterFormatOf,
  validateBodyVariables,
} from './template-variables'

describe('parameterFormatOf', () => {
  it('trata a ausência do campo como posicional', () => {
    expect(parameterFormatOf(undefined)).toBe('POSITIONAL')
    expect(parameterFormatOf('POSITIONAL')).toBe('POSITIONAL')
  })

  it('reconhece o formato nomeado', () => {
    expect(parameterFormatOf('NAMED')).toBe('NAMED')
    expect(parameterFormatOf('named')).toBe('NAMED')
  })
})

describe('bodyVariableKeys', () => {
  it('devolve as chaves na ordem de aparição, sem repetir', () => {
    expect(
      bodyVariableKeys('Olá {{nome}}, pedido {{ codigo }}, tchau {{nome}}'),
    ).toEqual(['nome', 'codigo'])
  })

  it('devolve vazio quando o corpo não tem variável', () => {
    expect(bodyVariableKeys('Bem-vindo')).toEqual([])
  })
})

describe('validateBodyVariables', () => {
  it('aceita corpo posicional só com números', () => {
    expect(validateBodyVariables('Olá {{1}}, {{2}}', 'POSITIONAL')).toBeNull()
  })

  it('aceita corpo nomeado só com nomes válidos', () => {
    expect(
      validateBodyVariables('Olá {{nome_cliente}}, {{pedido2}}', 'NAMED'),
    ).toBeNull()
  })

  it('aceita corpo sem variável nos dois formatos', () => {
    expect(validateBodyVariables('Oi', 'POSITIONAL')).toBeNull()
    expect(validateBodyVariables('Oi', 'NAMED')).toBeNull()
  })

  it('recusa nome em template posicional como mistura de formatos', () => {
    expect(validateBodyVariables('Olá {{nome}}', 'POSITIONAL')).toEqual({
      code: 'mixed_formats',
      key: 'nome',
    })
  })

  it('recusa número em template nomeado como mistura de formatos', () => {
    expect(validateBodyVariables('Olá {{1}} {{nome}}', 'NAMED')).toEqual({
      code: 'mixed_formats',
      key: '1',
    })
  })

  it.each(['Nome', 'nome cliente', 'nomé', 'nome-cliente', ''])(
    'recusa o nome inválido "%s" em template nomeado',
    key => {
      expect(validateBodyVariables(`Olá {{${key}}}`, 'NAMED')).toEqual({
        code: 'invalid_name',
        key: key.trim(),
      })
    },
  )
})

describe('namedVariablesWithoutExample', () => {
  it('lista as variáveis sem exemplo preenchido', () => {
    expect(
      namedVariablesWithoutExample('{{a}} e {{b}} e {{c}}', [
        { param_name: 'a', example: 'x' },
        { param_name: 'b', example: '  ' },
      ]),
    ).toEqual(['b', 'c'])
  })

  it('devolve vazio quando todas têm exemplo', () => {
    expect(
      namedVariablesWithoutExample('{{a}}', [
        { param_name: 'a', example: 'x' },
      ]),
    ).toEqual([])
  })
})
