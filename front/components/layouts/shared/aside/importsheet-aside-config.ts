import type { NavLink } from '../../types/types'

export const IMPORTSHEET_ASIDE_CONFIG = {
  logo: '/images/importsheet/logo.png',
  logoSize: 'lg' as const,
  brandIcon:
    'https://www.crmthink.com.br/wp-content/uploads/2020/06/favicon.png',
  brandName: 'CRMThink',
  links: [
    {
      href: '/importsheet/importacoes',
      label: 'importacoes',
    },
    {
      href: '/importsheet/configuracoes',
      label: 'configuracoes',
    },
    {
      href: '/importsheet/pagamentos',
      label: 'pagamentos',
    },
    {
      href: '/importsheet/logs',
      label: 'logs',
    },
    {
      href: '/importsheet/ajuda',
      label: 'ajuda',
      support: true,
    },
  ] satisfies NavLink[],
  linksNamespace: 'importsheet/aside',
  languages: [
    { code: 'pt', flag: '/images/i18n-icon/4x3/br.svg' },
    { code: 'en', flag: '/images/i18n-icon/4x3/us.svg' },
    { code: 'es', flag: '/images/i18n-icon/4x3/es.svg' },
  ],
  bgColor: '#ffffff', // cor de fundo, branco
  activeColor: '#d1fae5', // cor de botao ativo -> verde claro do app
  activeTextColor: '#2E6F40', // texto do item selecionado -> verde da marca
  borderColor: '#e5e7eb', // cor da borda das caixas
  accentColor: '#2E6F40', // cor das sobreposicoes -> verde da marca
  betaMode: true,
}
