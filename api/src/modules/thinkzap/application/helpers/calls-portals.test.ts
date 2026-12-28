import { describe, expect, it } from 'vitest'
import { isCallsAllowed } from './calls-portals'

const allowed = (domain: string, portals: string, enabled = true) =>
  isCallsAllowed(domain, { enabled, portals })

describe('isCallsAllowed', () => {
  it('libera só os portais listados', () => {
    const lista = 'acme.bitrix24.com.br, outro.bitrix24.com'

    expect(allowed('acme.bitrix24.com.br', lista)).toBe(true)
    expect(allowed('outro.bitrix24.com', lista)).toBe(true)
    expect(allowed('fora.bitrix24.com', lista)).toBe(false)
  })

  it('aceita protocolo, barra final e maiúsculas', () => {
    expect(
      allowed('acme.bitrix24.com.br', 'https://ACME.bitrix24.com.br/'),
    ).toBe(true)
  })

  it('* libera todos', () => {
    expect(allowed('qualquer.bitrix24.com', '*')).toBe(true)
  })

  it('lista vazia não libera ninguém', () => {
    expect(allowed('acme.bitrix24.com.br', '')).toBe(false)
  })

  it('a flag do ambiente continua mandando', () => {
    expect(allowed('acme.bitrix24.com.br', '*', false)).toBe(false)
  })
})
