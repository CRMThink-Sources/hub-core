import { PlatformInstallationNotLinkedError } from './platform.error'
import type { PlatformApps } from './platform-apps'

export type PlatformBitrixToken = {
  installationId: number
  accessToken: string
  refresh: (staleAccessToken: string) => Promise<string>
}

/** `core_apps.spa_id` é o installationId do platform; só aceita inteiro positivo. */
export function parseInstallationId(
  raw: string | null | undefined,
): number | null {
  if (!raw || !/^\d+$/.test(raw.trim())) return null
  const id = Number(raw.trim())
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

/**
 * Token Bitrix pelo platform para app gerido por ele; `null` para os demais,
 * que seguem com a credencial do hub-core.
 */
export async function resolvePlatformBitrixToken(
  apps: PlatformApps,
  app: { id: string; appCodeId: string; spaId?: string | null },
): Promise<PlatformBitrixToken | null> {
  if (!apps.isManaged(app.appCodeId)) return null

  const installationId = parseInstallationId(app.spaId)
  if (installationId === null) {
    throw new PlatformInstallationNotLinkedError(app.appCodeId, app.id)
  }

  const client = apps.client(app.appCodeId)
  const token = await client.getToken(installationId)
  return {
    installationId,
    accessToken: token.accessToken,
    refresh: async stale =>
      (await client.refreshToken(installationId, stale)).accessToken,
  }
}
