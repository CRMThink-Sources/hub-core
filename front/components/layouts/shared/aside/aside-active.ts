/**
 * Decide se o item do menu é o da página atual.
 *
 * - `activeRoute`, quando o app o informa, manda: é a escolha explícita do layout.
 * - Rota idêntica acende o item.
 * - Uma subpágina (`/thinkzap/campanhas/abc`) mantém aceso o item da seção
 *   (`/thinkzap/campanhas`): sem isso o detalhe de uma lista deixaria o menu sem destaque.
 * - O Início fica de fora do casamento por prefixo, porque `/thinkzap` é prefixo de todas
 *   as outras rotas e ficaria sempre aceso.
 *
 * O prefixo exige a barra (`href + '/'`): `/thinkzap/envios-antigos` não acende
 * `/thinkzap/envios`.
 */
export function isActiveRoute(input: {
  href: string
  pathname: string | null | undefined
  homeHref?: string
  activeRoute?: string
}): boolean {
  const { href, pathname, homeHref, activeRoute } = input
  if (activeRoute) return activeRoute === href
  if (!pathname) return false
  if (pathname === href) return true
  return href !== homeHref && pathname.startsWith(`${href}/`)
}
