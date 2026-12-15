import { describe, expect, it } from 'vitest'
import { THINKZAP_ASIDE_CONFIG } from './thinkzap-aside-config'
import { filterThinkzapAsideLinks } from './thinkzap-aside-links'

const hrefs = (input: Parameters<typeof filterThinkzapAsideLinks>[1]) =>
  filterThinkzapAsideLinks(THINKZAP_ASIDE_CONFIG.links, input).map(l => l.href)

describe('filterThinkzapAsideLinks', () => {
  it('a config tem o item envios', () => {
    expect(THINKZAP_ASIDE_CONFIG.links).toContainEqual(
      expect.objectContaining({ href: '/thinkzap/envios', label: 'envios' }),
    )
  })

  it('usuário sem papel de administrador com canAccess vê Envios e não vê Administração', () => {
    const result = hrefs({
      canManageAccess: false,
      thinkzapAccess: { canAccess: true },
      thinkbotMenuEnabled: true,
    })
    expect(result).toContain('/thinkzap/envios')
    expect(result).not.toContain('/thinkzap/administracao')
  })

  it('sem canAccess o item some junto com home, conexões e insights', () => {
    const result = hrefs({
      canManageAccess: false,
      thinkzapAccess: { canAccess: false },
      thinkbotMenuEnabled: true,
    })
    expect(result).not.toContain('/thinkzap/envios')
    expect(result).not.toContain('/thinkzap/insights')
  })

  describe('Campanhas', () => {
    it('a config tem o item campanhas', () => {
      expect(THINKZAP_ASIDE_CONFIG.links).toContainEqual(
        expect.objectContaining({
          href: '/thinkzap/campanhas',
          label: 'campanhas',
        }),
      )
    })

    it('administrador com acesso vê Campanhas', () => {
      expect(
        hrefs({
          canManageAccess: true,
          thinkzapAccess: { canAccess: true },
          thinkbotMenuEnabled: true,
        }),
      ).toContain('/thinkzap/campanhas')
    })

    it('usuário sem papel de administrador não vê Campanhas, mesmo com acesso', () => {
      expect(
        hrefs({
          canManageAccess: false,
          thinkzapAccess: { canAccess: true },
          thinkbotMenuEnabled: true,
        }),
      ).not.toContain('/thinkzap/campanhas')
    })

    it('administrador sem acesso ao ThinkZap em si não vê Campanhas', () => {
      expect(
        hrefs({
          canManageAccess: true,
          thinkzapAccess: { canAccess: false },
          thinkbotMenuEnabled: true,
        }),
      ).not.toContain('/thinkzap/campanhas')
    })

    it('enquanto a permissão carrega, o administrador já vê o item e os demais não', () => {
      const loading = (canManageAccess: boolean) =>
        hrefs({
          canManageAccess,
          thinkzapAccess: undefined,
          thinkbotMenuEnabled: true,
        })

      expect(loading(true)).toContain('/thinkzap/campanhas')
      expect(loading(false)).not.toContain('/thinkzap/campanhas')
    })
  })

  describe('Insights', () => {
    const insights = '/thinkzap/insights'

    it('administrador com acesso vê Insights', () => {
      expect(
        hrefs({
          canManageAccess: true,
          thinkzapAccess: { canAccess: true },
          thinkbotMenuEnabled: true,
        }),
      ).toContain(insights)
    })

    it('usuário sem papel de administrador não vê Insights, mesmo com acesso', () => {
      expect(
        hrefs({
          canManageAccess: false,
          thinkzapAccess: { canAccess: true },
          thinkbotMenuEnabled: true,
        }),
      ).not.toContain(insights)
    })

    it('administrador sem acesso ao ThinkZap em si não vê Insights', () => {
      expect(
        hrefs({
          canManageAccess: true,
          thinkzapAccess: { canAccess: false },
          thinkbotMenuEnabled: true,
        }),
      ).not.toContain(insights)
    })
  })

  it('administrador também vê Envios', () => {
    expect(
      hrefs({
        canManageAccess: true,
        thinkzapAccess: { canAccess: true },
        thinkbotMenuEnabled: false,
      }),
    ).toContain('/thinkzap/envios')
  })
})
