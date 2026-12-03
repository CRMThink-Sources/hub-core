import type { AsideIconName } from '../shared/aside/aside-icons'

export interface NavLink {
  href: string
  label: string
  /** Imagem (caminho) usada por apps antigos. Prefira `iconName`. */
  icon?: string
  /**
   * Ícone de linha do menu, pelo nome (serializável: a config pode vir de um Server
   * Component, que não passa função para o Client Component do menu).
   */
  iconName?: AsideIconName
  /**
   * Chave de tradução (no `linksNamespace`) do rótulo da seção em que o item aparece.
   * Itens sem `group` ficam no topo, sem rótulo; itens com a mesma chave se juntam.
   */
  group?: string
  /** Item vai para a seção Suporte, abaixo de "Falar com o suporte" (ex.: Ajuda). */
  support?: boolean
}

export interface Language {
  code: string
  flag: string
}

export interface AsideProps {
  logo: string
  /** `lg`: arte com margem larga (ex.: selo do ClickSign) ocupa a largura do menu. */
  logoSize?: 'default' | 'lg'
  /** Quando presente, o logo vira link para essa rota. Sem isso, é só imagem. */
  homeHref?: string
  brandIcon: string
  brandName: string
  links: NavLink[]
  languages: Language[]
  onLanguageChange?: (code: string) => void
  activeRoute?: string
  bgColor?: string
  activeColor?: string
  activeTextColor?: string
  inactiveTextColor?: string
  hoverColor?: string
  borderColor?: string
  accentColor?: string
  betaMode?: boolean
  linksNamespace?: string
}
