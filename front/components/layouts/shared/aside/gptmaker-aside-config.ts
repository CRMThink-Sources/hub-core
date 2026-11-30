import type { NavLink } from '../../types/types'

export const GPTMAKER_ASIDE_CONFIG = {
  logo: '/images/gptmaker/logo.png',
  brandIcon:
    'https://www.crmthink.com.br/wp-content/uploads/2020/06/favicon.png',
  brandName: 'CRMThink',
  links: [
    {
      href: '/gptmaker/agentes',
      label: 'agentes',
      iconName: 'bot',
    },
    {
      href: '/gptmaker/bots',
      label: 'bots',
      iconName: 'bot',
    },
  ] satisfies NavLink[],
  linksNamespace: 'gptmaker/aside',
  languages: [
    { code: 'pt', flag: '/images/i18n-icon/4x3/br.svg' },
    { code: 'en', flag: '/images/i18n-icon/4x3/us.svg' },
    { code: 'es', flag: '/images/i18n-icon/4x3/es.svg' },
  ],
  bgColor: '#F9F9FB',
}
