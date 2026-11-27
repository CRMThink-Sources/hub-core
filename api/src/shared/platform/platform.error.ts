/**
 * O platform respondeu com erro. Decida pelo `code` (ex.: `NO_SUBSCRIPTION`,
 * `SUBSCRIPTION_ALREADY_EXISTS`), nunca pela mensagem. Resposta sem o envelope
 * `{error: {code}}` vira `HTTP_<status>`.
 */
export class PlatformError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'PlatformError'
  }
}

/**
 * A chamada ao platform não teve resposta HTTP (tempo esgotado ou rede). Quem
 * chama trata como indisponibilidade temporária: o platform tenta de novo nos
 * webhooks e o front mostra "tente mais tarde".
 */
export class PlatformRequestError extends Error {
  constructor(
    readonly kind: 'timeout' | 'network',
    message: string,
  ) {
    super(message)
    this.name = 'PlatformRequestError'
  }
}

/**
 * O app não tem PLATFORM_URL ou apiKey configurados neste ambiente. Configure
 * PLATFORM_URL e PLATFORM_<APP>_API_KEY no .env da API (ver .env.example).
 */
export class PlatformNotConfiguredError extends Error {
  constructor(readonly appCode: string) {
    super(
      `Integração com o platform não configurada para ${appCode}: defina PLATFORM_URL e a apiKey do app no .env da API.`,
    )
    this.name = 'PlatformNotConfiguredError'
  }
}

/**
 * App gerido pelo platform sem `core_apps.spa_id`, que é o installationId no
 * platform. Sem ele não há como pedir o token. Rode o backfill de spa_id e a
 * importação do platform, ou peça ao cliente para reinstalar pelo Market.
 */
export class PlatformInstallationNotLinkedError extends Error {
  constructor(
    readonly appCode: string,
    readonly appId: string,
  ) {
    super(
      `Instalação ${appId} de ${appCode} sem vínculo com o platform (spa_id vazio): rode a importação no platform ou reinstale o app pelo Market.`,
    )
    this.name = 'PlatformInstallationNotLinkedError'
  }
}

/**
 * JWT de sessão do platform inválido: assinatura, emissor, audiência, validade
 * ou claims fora do esperado. O front deve criar outra sessão com o auth do BX24.
 */
export class InvalidPlatformSessionError extends Error {
  constructor(readonly reason: string) {
    super(`Sessão do platform inválida: ${reason}.`)
    this.name = 'InvalidPlatformSessionError'
  }
}
