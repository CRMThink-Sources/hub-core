import type { Router } from 'express'
import { env } from '@/config/env'
import { CLICKSIGN_APP_CODE_ID } from '@/modules/clicksign/clicksign.constants'
import { IMPORTSHEET_APP_CODE_ID } from '@/modules/importsheet/importsheet.constants'
import { prisma } from '@/config/prisma.js'
import { redisConnection } from '@/queue/redis-connection'
import { PrismaAplicationRepository } from '@/modules/application/infra/prisma/repositories/prisma-aplications.repository'
import { BitrixAplicationTitleReader } from '@/modules/application/infra/bitrix/readers/bitrix-aplication-title.reader'
import { BitrixClient } from '@/shared/infra/clients/bitrix.client'
import { BitrixRestClient } from '@/shared/infra/clients/bitrix-rest.client'
import { ensureEventBindings } from '@/shared/infra/clients/ensure-event-bindings'
import { PrismaAvailableAppRepository } from '@/shared/infra/persistence/repositories/prisma-available-app.repository'
import { PrismaDomainRepository } from '@/shared/infra/persistence/repositories/prisma-domain.repository'
import { PrismaInstalledAppRepository } from '@/shared/infra/persistence/repositories/prisma-installed-app.repository'
import { appInstallerRegistry } from '@/shared/infra/setup-app-installers'
import { getPlatformApps } from './platform-apps'
import {
  PlatformSubscriptionCache,
  redisPlatformCacheStore,
} from './platform-cache'
import { installPlatformInstallation } from './install-platform-installation'
import { handlePlatformEvent } from './handle-platform-event'
import {
  makePlatformWebhooksRouter,
  type PlatformWebhookApp,
} from './platform-webhooks.router'

// Slug da URL cadastrada no platform → core_app_codes.id.
const SLUGS: Record<string, string> = {
  importsheet: IMPORTSHEET_APP_CODE_ID,
  clicksign: CLICKSIGN_APP_CODE_ID,
}

export function makePlatformWebhooks(): Router {
  const platformApps = getPlatformApps()
  const store = redisPlatformCacheStore(redisConnection)
  const subscriptions = new PlatformSubscriptionCache(store)
  const installedApps = new PrismaInstalledAppRepository()
  const domains = new PrismaDomainRepository()
  const availableApps = new PrismaAvailableAppRepository()
  // linkSpaItem só escreve `core_apps.spa_id`; o leitor de título do portal
  // interno não é usado nesse caminho.
  const aplications = new PrismaAplicationRepository(
    prisma,
    new BitrixAplicationTitleReader(
      new BitrixClient({ webhook: env.crmthinkWebhookUrl }),
    ),
  )

  return makePlatformWebhooksRouter(slug => {
    const appCode = SLUGS[slug]
    if (!appCode || !platformApps.isConfigured(appCode)) return null
    const platform = platformApps.client(appCode)
    const platformAppCode = platformApps.platformAppCode(appCode)

    const app: PlatformWebhookApp = {
      appCode,
      webhookSecrets: platformApps.webhookSecrets(appCode),
      install: payload =>
        installPlatformInstallation(
          {
            appCode,
            platformAppCode,
            platformUrl: env.platform.url,
            platform,
            availableApps,
            domains,
            installedApps,
            linkSpaItem: (appId, spaId) =>
              aplications.linkSpaItem(appId, spaId),
            installers: appInstallerRegistry,
            makeBitrixClient: (domain, accessToken) =>
              new BitrixRestClient(domain, accessToken),
            bindEvents: ensureEventBindings,
          },
          payload,
        ),
      handleEvent: event =>
        handlePlatformEvent(
          {
            appCode,
            platformAppCode,
            platform,
            store,
            subscriptions,
            deactivateInstallation: (appCodeId, installationId) =>
              installedApps.deactivateBySpaId(
                appCodeId,
                String(installationId),
              ),
          },
          event,
        ),
    }
    return app
  })
}
