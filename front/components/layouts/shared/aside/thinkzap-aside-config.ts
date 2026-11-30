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
      // icon: '/images/thinkzap/home.png',
    },
    {
      href: '/thinkzap/conexoes',
      label: 'conexoes',
      // icon: '/images/thinkzap/connection.png',
    },
    // Painel de atendimento (Insights). Mesmo gate de `/thinkzap/conexoes` em
    // `(thinkzap)/layout.tsx`: quem não usa o ThinkZap não vê o painel.
    {
      href: '/thinkzap/insights',
      label: 'insights',
    },
    // Histórico de envios com status de entrega. Visível para todo usuário com
    // acesso ao ThinkZap (`canAccess`); o recorte por operador é feito na API.
    {
      href: '/thinkzap/envios',
      label: 'envios',
    },
    // Andamento das campanhas de marketing do Bitrix. Só administrador: a campanha não
    // tem remetente e o detalhe mostra o telefone dos contatos. O gate está em
    // `filterThinkzapAsideLinks` e, para a rota, em `(thinkzap)/layout.tsx`.
    {
      href: '/thinkzap/campanhas',
      label: 'campanhas',
    },
    // `/thinkzap/financeiro` saiu com a cobrança antiga; a tela nova entra aqui.
    // Permissões e notificações de conexão, em sub-abas da mesma página.
    {
      href: '/thinkzap/administracao',
      label: 'administracao',
      // icon: '/images/thinkzap/manual.png',
    },
    {
      href: '/thinkzap/bots',
      label: 'bots',
    },
    {
      href: '/thinkzap/logs',
      label: 'logs',
      // icon: '/images/thinkzap/manual.png',
    },
    // Melhorias disponíveis e em breve. Visível para todo usuário do ThinkZap:
    // `(thinkzap)/layout.tsx` não filtra este item.
    {
      href: '/thinkzap/novidades',
      label: 'novidades',
    },
    // Manual e diretrizes de uso, na mesma página.
    {
      href: '/thinkzap/ajuda',
      label: 'ajuda',
      // icon: '/images/thinkzap/manual.png',
    },
  ],
  linksNamespace: 'thinkzap/aside',
  languages: [
    { code: 'pt', flag: '/images/i18n-icon/4x3/br.svg' },
    { code: 'en', flag: '/images/i18n-icon/4x3/us.svg' },
    { code: 'es', flag: '/images/i18n-icon/4x3/es.svg' },
  ],
  bgColor: '#F9F9FB', // cor de fundo, branco
  activeColor: '#d9fce6', // cor de botao ativo -> verde claro
  activeTextColor: '#000000', // preto
  hoverColor: '#e8fdf0', // cor que fica ao mouse passar pela opcao
  borderColor: '#e5e7eb', // cor da borda das caixas
  accentColor: '#5A997E', // cor das sobreposicoes
  betaMode: true,
}
