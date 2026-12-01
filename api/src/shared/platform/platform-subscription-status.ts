import { logger } from '@/shared/infra/logger'
import type { PlatformApps } from './platform-apps'
import { parseInstallationId } from './platform-bitrix-token'
import type { PlatformSubscriptionCache } from './platform-cache'
import type {
  PlatformSubscription,
  PlatformSubscriptionStatus,
} from './platform.types'

/**
 * Status que contam como assinante. `past_due` ainda está em cobrança; trial
 * não conta. O front usa a mesma lista (billing.constants no front).
 */
export const PAID_STATUSES: readonly PlatformSubscriptionStatus[] = [
  'active',
  'past_due',
]

export function isPaidSubscription(
  subscription: PlatformSubscription | null,
): boolean {
  return subscription !== null && PAID_STATUSES.includes(subscription.status)
}

/**
 * Assinatura atual com cache de 5 min (invalidado pelos eventos
 * `subscription.*`). Para a regra de cada app decidir o que libera.
 */
export class PlatformSubscriptionReader {
  constructor(
    private readonly apps: PlatformApps,
    private readonly cache: Pick<PlatformSubscriptionCache, 'get' | 'set'>,
  ) {}

  /** Lê no platform e atualiza o cache (tela de assinatura, polling). */
  async fresh(
    appCode: string,
    installationId: number,
  ): Promise<PlatformSubscription | null> {
    const subscription = await this.apps
      .client(appCode)
      .getSubscription(installationId)
    await this.cache.set(appCode, installationId, subscription)
    return subscription
  }

  async current(
    appCode: string,
    installationId: number,
  ): Promise<PlatformSubscription | null> {
    const cached = await this.cache.get(appCode, installationId)
    if (cached) return cached.subscription
    return this.fresh(appCode, installationId)
  }

  /**
   * `true`/`false` = assinante ou não. `null` = não deu para saber (platform
   * fora, app não integrado ou instalação sem vínculo); o fallback é do app.
   */
  async isSubscriber(
    appCode: string,
    installationId: number,
  ): Promise<boolean | null> {
    if (!this.apps.isConfigured(appCode)) return null
    try {
      return isPaidSubscription(await this.current(appCode, installationId))
    } catch (error) {
      logger.warn(
        {
          appCode,
          installationId,
          err: error instanceof Error ? error.message : String(error),
        },
        'platform subscription: não foi possível consultar',
      )
      return null
    }
  }

  /** Mesmo que `isSubscriber`, a partir da linha de `core_apps`. */
  isInstalledAppSubscriber(app: {
    appCodeId: string
    spaId?: string | null
  }): Promise<boolean | null> {
    const installationId = parseInstallationId(app.spaId)
    if (installationId === null) return Promise.resolve(null)
    return this.isSubscriber(app.appCodeId, installationId)
  }
}
