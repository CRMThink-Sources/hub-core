import type { NavLink } from '../../types/types'

export const THINKZAP_ASIDE_CONFIG = {
  logo: '/images/thinkzap/logo-aside.svg',
  homeHref: '/thinkzap',
  brandIcon:
    'https://www.crmthink.com.br/wp-content/uploads/2020/06/favicon.png',
  brandName: 'CRMThink',
  links: [
    {
      href: '/thinkzap',
      label: 'home',
      iconName: 'home',
      // icon: '/images/thinkzap/home.png',
    },
    {
      href: '/thinkzap/conexoes',
      label: 'conexoes',
      iconName: 'plug',
      group: 'canais',
      // icon: '/images/thinkzap/connection.png',
    },
    // Histórico de envios com status de entrega. Visível para todo usuário com
    // acesso ao ThinkZap (`canAccess`); o recorte por operador é feito na API.
    {
      href: '/thinkzap/envios',
      label: 'envios',
      iconName: 'send',
      group: 'mensagens',
    },
    // Andamento das campanhas de marketing do Bitrix. Só administrador: a campanha não
    // tem remetente e o detalhe mostra o telefone dos contatos. O gate está em
    // `filterThinkzapAsideLinks` e, para a rota, em `(thinkzap)/layout.tsx`.
    {
      href: '/thinkzap/campanhas',
      label: 'campanhas',
      iconName: 'megaphone',
      group: 'mensagens',
    },
    // Painel de atendimento (Insights). Mesmo gate de `/thinkzap/conexoes` em
    // `(thinkzap)/layout.tsx`: quem não usa o ThinkZap não vê o painel.
    {
      href: '/thinkzap/insights',
      label: 'insights',
      iconName: 'chart',
      group: 'gestao',
    },
    // `/thinkzap/financeiro` saiu com a cobrança antiga; a tela nova entra aqui.
    // Permissões e notificações de conexão, em sub-abas da mesma página.
    {
      href: '/thinkzap/administracao',
      label: 'administracao',
      iconName: 'shield',
      group: 'gestao',
      // icon: '/images/thinkzap/manual.png',
    },
    {
      href: '/thinkzap/bots',
      label: 'bots',
      iconName: 'bot',
      group: 'canais',
    },
    // {
    //   href: '/thinkzap/logs',
    //   label: 'logs',
    //   iconName: 'logs',
    //   group: 'gestao',
    //   // icon: '/images/thinkzap/manual.png',
    // },
    // Melhorias disponíveis e em breve. Visível para todo usuário do ThinkZap:
    // `(thinkzap)/layout.tsx` não filtra este item.
    {
      href: '/thinkzap/novidades',
      label: 'novidades',
      iconName: 'sparkles',
      group: 'recursos',
    },
    // Manual e diretrizes de uso, na mesma página.
    {
      href: '/thinkzap/ajuda',
      label: 'ajuda',
      iconName: 'help',
      group: 'recursos',
      // icon: '/images/thinkzap/manual.png',
    },
  ] satisfies NavLink[],
  linksNamespace: 'thinkzap/aside',
  languages: [
    { code: 'pt', flag: '/images/i18n-icon/4x3/br.svg' },
    { code: 'en', flag: '/images/i18n-icon/4x3/us.svg' },
    { code: 'es', flag: '/images/i18n-icon/4x3/es.svg' },
  ],
  bgColor: '#ffffff', // cor de fundo, branco
  activeColor: '#d9fce6', // cor de botao ativo -> verde claro
  activeTextColor: '#166534', // verde escuro: legível sobre o fundo do item ativo
  borderColor: '#e5e7eb', // cor da borda das caixas
  accentColor: '#5A997E', // cor das sobreposicoes
  betaMode: true,
}
