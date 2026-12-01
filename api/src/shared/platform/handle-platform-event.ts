import { logger } from '@/shared/infra/logger'
import { PlatformError } from './platform.error'
import type { PlatformCacheStore } from './platform-cache'
import type { PlatformSubscriptionCache } from './platform-cache'
import type { PlatformClient } from './platform-client'
import type { PlatformEvent } from './platform.types'

export type PlatformEventResult = 'processed' | 'duplicate' | 'ignored'

export type HandlePlatformEventDeps = {
  /** core_app_codes.id */
  appCode: string
  /** Code do app no platform, o que vem no evento. */
  platformAppCode: string
  platform: Pick<PlatformClient, 'getInstallation' | 'forgetToken'>
  store: PlatformCacheStore
  subscriptions: Pick<PlatformSubscriptionCache, 'invalidate'>
  /** Marca `core_apps` da instalação como INACTIVE; devolve linhas afetadas. */
  deactivateInstallation: (
    appCodeId: string,
    installationId: number,
  ) => Promise<number>
}

// O platform tenta de novo por até 24h; 48h cobre a janela com folga.
const DEDUPE_TTL_MS = 48 * 3600_000

export function eventDedupeKey(appCode: string, eventId: string): string {
  return `platform:event:${appCode}:${eventId}`
}

/**
 * Eventos do platform (`POST <webhookUrl>`). Entrega é "pelo menos uma vez":
 * o `eventId` descarta repetidos. Se o processamento falhar, a marca sai e a
 * exceção sobe para o platform reenviar.
 */
export async function handlePlatformEvent(
  deps: HandlePlatformEventDeps,
  event: PlatformEvent,
): Promise<PlatformEventResult> {
  const log = {
    appCode: deps.appCode,
    eventId: event.eventId,
    type: event.type,
    installationId: event.installationId,
  }

  if (event.appCode !== deps.platformAppCode) {
    logger.warn(log, 'platform event: evento de outro app, ignorado')
    return 'ignored'
  }

  const key = eventDedupeKey(deps.appCode, event.eventId)
  if (!(await deps.store.setIfAbsent(key, '1', DEDUPE_TTL_MS))) {
    return 'duplicate'
  }

  try {
    const result = await process(deps, event)
    logger.info({ ...log, result }, 'platform event: recebido')
    return result
  } catch (error) {
    await deps.store.del(key)
    throw error
  }
}

async function process(
  deps: HandlePlatformEventDeps,
  event: PlatformEvent,
): Promise<PlatformEventResult> {
  if (event.type === 'installation.removed') {
    return removeInstallation(deps, event.installationId)
  }
  if (event.type.startsWith('subscription.')) {
    await deps.subscriptions.invalidate(deps.appCode, event.installationId)
    return 'processed'
  }
  return 'ignored'
}

/**
 * Só desativa depois de confirmar no platform: um `installation.removed`
 * atrasado, chegando depois de uma reinstalação, não pode derrubar o app.
 */
async function removeInstallation(
  deps: HandlePlatformEventDeps,
  installationId: number,
): Promise<PlatformEventResult> {
  try {
    const installation = await deps.platform.getInstallation(installationId)
    if (installation.status !== 'UNINSTALLED') return 'ignored'
  } catch (error) {
    const gone =
      error instanceof PlatformError &&
      (error.status === 404 || error.status === 410)
    if (!gone) throw error
  }

  await deps.deactivateInstallation(deps.appCode, installationId)
  deps.platform.forgetToken(installationId)
  return 'processed'
}
