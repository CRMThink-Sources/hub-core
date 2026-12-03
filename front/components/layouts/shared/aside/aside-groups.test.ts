import { describe, expect, it } from 'vitest'
import { ASIDE_ICONS, asideIconOf } from './aside-icons'
import { groupAsideLinks } from './aside-groups'
import { THINKZAP_ASIDE_CONFIG } from './thinkzap-aside-config'
import { filterThinkzapAsideLinks } from './thinkzap-aside-links'

const link = (label: string, group?: string) => ({
  href: `/${label}`,
  label,
  group,
})

describe('groupAsideLinks', () => {
  it('itens sem seção ficam no topo, sem rótulo', () => {
    const groups = groupAsideLinks([link('home'), link('a', 'g1')])

    expect(groups.map(group => group.key)).toEqual([null, 'g1'])
    expect(groups[0]?.links.map(l => l.label)).toEqual(['home'])
  })

  it('junta os itens da mesma seção e mantém a ordem original', () => {
    const groups = groupAsideLinks([
      link('a', 'g1'),
      link('b', 'g2'),
      link('c', 'g1'),
    ])

    expect(groups.map(group => group.key)).toEqual(['g1', 'g2'])
    expect(groups[0]?.links.map(l => l.label)).toEqual(['a', 'c'])
  })

  it('lista vazia não gera seção', () => {
    expect(groupAsideLinks([])).toEqual([])
  })

  it('app sem nenhuma seção vira um grupo único sem rótulo', () => {
    const groups = groupAsideLinks([link('a'), link('b')])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.key).toBeNull()
    expect(groups[0]?.links).toHaveLength(2)
  })
})

describe('asideIconOf', () => {
  it('resolve cada nome do mapa e devolve null para nome desconhecido ou ausente', () => {
    for (const name of Object.keys(ASIDE_ICONS)) {
      expect(asideIconOf(name), name).not.toBeNull()
    }
    expect(asideIconOf('nao-existe')).toBeNull()
    expect(asideIconOf(undefined)).toBeNull()
  })
})

describe('menu do ThinkZap', () => {
  const links = THINKZAP_ASIDE_CONFIG.links

  it('todo item tem ícone conhecido', () => {
    for (const item of links) {
      expect(asideIconOf(item.iconName), item.href).not.toBeNull()
    }
  })

  it('só o Início fica no topo; os demais têm seção', () => {
    const topLevel = links
      .filter(item => !item.group && !('support' in item && item.support))
      .map(item => item.href)

    expect(topLevel).toEqual(['/thinkzap'])
  })

  it('Ajuda fica na seção Suporte', () => {
    const support = links
      .filter(item => 'support' in item && item.support)
      .map(item => item.href)

    expect(support).toEqual(['/thinkzap/ajuda'])
  })

  it('sem permissão alguma, uma seção inteira some junto com o rótulo', () => {
    const visible = filterThinkzapAsideLinks(links, {
      canManageAccess: false,
      thinkzapAccess: { canAccess: false, canAccessThinkbot: false },
      thinkbotMenuEnabled: true,
    })
    const keys = groupAsideLinks(visible).map(group => group.key)

    // Sem acesso, as seções cujos itens todos exigem permissão somem inteiras.
    for (const group of groupAsideLinks(visible)) {
      expect(group.links.length).toBeGreaterThan(0)
    }
    expect(keys).not.toContain('canais')
    expect(keys).not.toContain('mensagens')
  })
})
