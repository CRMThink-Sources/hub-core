import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Mesma abordagem de `routes-sends-access.test.ts`: `routes.ts` não tem harness de
 * rota, então a fiação é conferida pelo texto. As três rotas da aba Campanhas têm de
 * ficar depois do `thinkzapAccessMiddleware` (quem não tem acesso ao ThinkZap leva 403)
 * e com `requireThinkzapAdmin`: a campanha não tem remetente e o detalhe expõe telefone
 * de contato, então operador comum não chega nem à lista.
 */
describe('rotas da aba Campanhas', () => {
  const source = readFileSync(join(__dirname, 'routes.ts'), 'utf8').replace(
    /\s+/g,
    '',
  )
  const middlewareAt = source.indexOf('router.use(thinkzapAccessMiddleware)')

  it.each([
    ['/campaigns', 'makeListCampaignsController'],
    ['/campaigns/:id', 'makeGetCampaignController'],
    ['/campaigns/:id/recipients', 'makeListCampaignRecipientsController'],
  ])(
    'GET %s fica depois do middleware, só para administrador',
    (path, factory) => {
      // Sem o ')' final: o Prettier pode deixar uma vírgula antes dele.
      const registration = `router.get('${path}',requireThinkzapAdmin,adaptControllerFactory(${factory})`
      const at = source.indexOf(registration)

      expect(middlewareAt).toBeGreaterThan(-1)
      expect(at).toBeGreaterThan(middlewareAt)
      // O texto real do registro: do `router.get(` até o próximo `router.`.
      const start = source.lastIndexOf('router.get(', at)
      const next = source.indexOf('router.', at + 1)
      const real = source.slice(start, next === -1 ? undefined : next)
      expect(real).toContain(factory)
      expect(real).toContain('requireThinkzapAdmin')
      expect(real).not.toContain('requireThinkzapCanAccess')
      expect(real).not.toContain('requireThinkzapPermission')
    },
  )

  it('não registra nenhuma outra rota de campanha (só leitura)', () => {
    const registrations = [...source.matchAll(/router\.(\w+)\('\/campaigns/g)]

    expect(registrations.map(match => match[1])).toEqual(['get', 'get', 'get'])
  })
})
