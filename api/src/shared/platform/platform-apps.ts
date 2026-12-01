import { env } from '@/config/env'
import { CLICKSIGN_APP_CODE_ID } from '@/modules/clicksign/clicksign.constants'
import { IMPORTSHEET_APP_CODE_ID } from '@/modules/importsheet/importsheet.constants'
import { PlatformClient } from './platform-client'
import { PlatformNotConfiguredError } from './platform.error'
import {
  createPlatformSessionVerifier,
  type PlatformSessionVerifier,
} from './platform-session-verifier'

// `appCode` é o id do app no hub-core (`core_app_codes.id`), chave de tudo que
// é local: flag, cache, core_apps. `platformAppCode` é o code do app no
// platform: o mesmo em staging/produção (a importação casa por ele), mas cada
// dev cadastra o seu (ex.: gustavo.clicksign). Não confundir com o code do
// Bitrix (`env.appCodes.*`), que só serve ao login.
export type PlatformAppConfig = {
  appCode: string
  platformAppCode?: string
  apiKey: string
  webhookSecrets: string[]
}

export type PlatformSettings = {
  url: string
  jwtIssuer: string
  managedApps: string[]
  apps: PlatformAppConfig[]
}

export function platformSettingsFromEnv(): PlatformSettings {
  return {
    url: env.platform.url,
    jwtIssuer: env.platform.jwtIssuer,
    managedApps: env.platform.managedApps,
    apps: [
      { appCode: IMPORTSHEET_APP_CODE_ID, ...env.platform.apps.importsheet },
      { appCode: CLICKSIGN_APP_CODE_ID, ...env.platform.apps.clicksign },
    ],
  }
}

/** Clientes e verificadores por app, criados uma vez e reaproveitados. */
export class PlatformApps {
  private readonly clients = new Map<string, PlatformClient>()
  private readonly verifiers = new Map<string, PlatformSessionVerifier>()

  constructor(private readonly settings: PlatformSettings) {}

  /** Só os apps desta lista falam com o platform. */
  supports(appCode: string): boolean {
    return this.settings.apps.some(app => app.appCode === appCode)
  }

  /** Token Bitrix deste app vem do platform (e o hub-core não o renova). */
  isManaged(appCode: string): boolean {
    return this.supports(appCode) && this.settings.managedApps.includes(appCode)
  }

  managedAppCodes(): string[] {
    return this.settings.managedApps.filter(appCode => this.supports(appCode))
  }

  /** Code do app no platform: `aud` do JWT, appCode dos webhooks e do handler. */
  platformAppCode(appCode: string): string {
    return this.find(appCode)?.platformAppCode || appCode
  }

  isConfigured(appCode: string): boolean {
    const app = this.find(appCode)
    return Boolean(this.settings.url && app?.apiKey)
  }

  client(appCode: string): PlatformClient {
    const config = this.require(appCode)
    let client = this.clients.get(appCode)
    if (!client) {
      client = new PlatformClient({
        baseUrl: this.settings.url,
        apiKey: config.apiKey,
      })
      this.clients.set(appCode, client)
    }
    return client
  }

  sessionVerifier(appCode: string): PlatformSessionVerifier {
    this.require(appCode)
    let verifier = this.verifiers.get(appCode)
    if (!verifier) {
      verifier = createPlatformSessionVerifier({
        platformUrl: this.settings.url,
        issuer: this.settings.jwtIssuer || this.settings.url,
        appCode: this.platformAppCode(appCode),
      })
      this.verifiers.set(appCode, verifier)
    }
    return verifier
  }

  webhookSecrets(appCode: string): string[] {
    return this.require(appCode).webhookSecrets
  }

  private find(appCode: string): PlatformAppConfig | undefined {
    return this.settings.apps.find(app => app.appCode === appCode)
  }

  private require(appCode: string): PlatformAppConfig {
    const app = this.find(appCode)
    if (!this.settings.url || !app?.apiKey) {
      throw new PlatformNotConfiguredError(appCode)
    }
    return app
  }
}

let shared: PlatformApps | null = null

export function getPlatformApps(): PlatformApps {
  shared ??= new PlatformApps(platformSettingsFromEnv())
  return shared
}
