import { describe, expect, it } from 'vitest'
import { isActiveRoute } from './aside-active'

const active = (
  href: string,
  pathname: string | null,
  extra: { homeHref?: string; activeRoute?: string } = {},
) => isActiveRoute({ href, pathname, ...extra })

describe('isActiveRoute', () => {
  it('rota idêntica acende o item', () => {
    expect(active('/thinkzap/envios', '/thinkzap/envios')).toBe(true)
  })

  it('subpágina mantém aceso o item da seção', () => {
    expect(active('/thinkzap/campanhas', '/thinkzap/campanhas/abc-123')).toBe(
      true,
    )
  })

  it('o prefixo exige a barra: rota parecida não acende', () => {
    expect(active('/thinkzap/envios', '/thinkzap/envios-antigos')).toBe(false)
  })

  it('o Início não acende nas outras rotas, mesmo sendo prefixo delas', () => {
    expect(
      active('/thinkzap', '/thinkzap/envios', { homeHref: '/thinkzap' }),
    ).toBe(false)
    expect(active('/thinkzap', '/thinkzap', { homeHref: '/thinkzap' })).toBe(
      true,
    )
  })

  it('app sem Início: o item raiz acende nas suas subpáginas', () => {
    expect(
      active('/importsheet/importacoes', '/importsheet/importacoes/42'),
    ).toBe(true)
  })

  it('itens de outra seção não acendem', () => {
    expect(active('/thinkzap/logs', '/thinkzap/campanhas/abc')).toBe(false)
  })

  it('activeRoute explícito manda sobre o pathname', () => {
    expect(
      active('/thinkzap/logs', '/thinkzap/logs', {
        activeRoute: '/thinkzap/envios',
      }),
    ).toBe(false)
    expect(
      active('/thinkzap/envios', '/thinkzap/logs', {
        activeRoute: '/thinkzap/envios',
      }),
    ).toBe(true)
  })

  it('sem pathname nada acende (primeiro render)', () => {
    expect(active('/thinkzap', null)).toBe(false)
    expect(active('/thinkzap', undefined as never)).toBe(false)
  })
})
