import type { AppInstaller } from '@/shared/domain/app-installer'
import type { InstalledApp } from '@/shared/domain/entities/installed-app'
import type { GetAvailableAppRepository } from '@/shared/domain/repositories/get-available-app.repository'
import type { UpsertDomainRepository } from '@/shared/domain/repositories/domain/upsert-domain.repository'
import type { UpsertInstalledAppRepository } from '@/shared/domain/repositories/instaled-app/upsert-installed-app.repository'
import type { BitrixRestClient } from '@/shared/infra/clients/bitrix-rest.client'
import type { EventBinding } from '@/shared/infra/clients/ensure-event-bindings'
import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { logger } from '@/shared/infra/logger'
import { PlatformError } from './platform.error'
import type { PlatformClient } from './platform-client'
import type {
  PlatformInstallationStatus,
  PlatformInstallerPayload,
} from './platform.types'

export type PlatformInstallResult =
  | { ok: true }
  | {
      ok: false
      // 422: não adianta tentar de novo; 503: o platform deixa INSTALL_PENDING
      // e o admin do portal pode clicar em "tentar novamente".
      httpStatus: 422 | 503
      code:
        | 'app_mismatch'
        | 'unknown_installation'
        | 'installation_mismatch'
        | 'platform_unavailable'
        | 'install_failed'
      message: string
    }

export type InstallPlatformInstallationDeps = {
  /** core_app_codes.id */
  appCode: string
  /** Code do app no platform, o que vem no payload. */
  platformAppCode: string
  platformUrl: string
  platform: Pick<PlatformClient, 'getInstallation' | 'getToken'>
  availableApps: Pick<GetAvailableAppRepository, 'getById'>
  domains: UpsertDomainRepository
  installedApps: UpsertInstalledAppRepository & {
    getByAppCodeAndDomainId(
      appCodeId: string,
      domainId: string,
    ): Promise<InstalledApp | null>
  }
  linkSpaItem: (appId: string, spaId: string) => Promise<unknown>
  installers: { get(appCode: string): AppInstaller | undefined }
  makeBitrixClient: (domain: string, accessToken: string) => BitrixRestClient
  bindEvents: (
    client: BitrixMethodCaller,
    bindings: EventBinding[],
  ) => Promise<void>
}

const INSTALLABLE: ReadonlySet<PlatformInstallationStatus> = new Set([
  'INSTALLING',
  'INSTALL_PENDING',
  'ACTIVE',
])

/**
 * Instalador chamado pelo platform (`POST <installerUrl>`) na instalação, na
 * reinstalação e no "tentar novamente". Idempotente: todo passo é upsert ou
 * bind que confere antes. Não grava credencial: o token fica no platform.
 *
 * O corpo vem assinado, mas mesmo assim os fatos são confirmados no platform
 * com a apiKey antes de escrever qualquer coisa.
 */
export async function installPlatformInstallation(
  deps: InstallPlatformInstallationDeps,
  payload: PlatformInstallerPayload,
): Promise<PlatformInstallResult> {
  const log = {
    appCode: deps.appCode,
    installationId: payload.installationId,
    domain: payload.domain,
    isReinstall: payload.isReinstall,
  }

  if (payload.appCode !== deps.platformAppCode) {
    return {
      ok: false,
      httpStatus: 422,
      code: 'app_mismatch',
      message: `Instalação de ${payload.appCode} enviada ao instalador de ${deps.platformAppCode}.`,
    }
  }

  let status: PlatformInstallationStatus
  try {
    const installation = await deps.platform.getInstallation(
      payload.installationId,
    )
    if (
      installation.memberId !== payload.memberId ||
      installation.domain !== payload.domain
    ) {
      return mismatch('memberId ou domain diferente do registrado no platform')
    }
    status = installation.status
  } catch (error) {
    if (error instanceof PlatformError && error.status === 404) {
      return {
        ok: false,
        httpStatus: 422,
        code: 'unknown_installation',
        message: 'Instalação não encontrada no platform para este app.',
      }
    }
    logger.warn(
      { ...log, err: error },
      'platform installer: platform indisponível',
    )
    return {
      ok: false,
      httpStatus: 503,
      code: 'platform_unavailable',
      message: 'Platform indisponível para confirmar a instalação.',
    }
  }

  if (!INSTALLABLE.has(status)) {
    return mismatch(`status ${status} não permite instalar`)
  }

  try {
    const availableApp = await deps.availableApps.getById(deps.appCode)
    const domain = await deps.domains.upsertDomain({
      name: payload.domain,
      memberId: payload.memberId,
    })
    // O payload do platform não traz email: mantém o que a linha já tinha.
    const existing = await deps.installedApps.getByAppCodeAndDomainId(
      availableApp.id,
      domain.id,
    )
    const app = await deps.installedApps.upsert({
      domainId: domain.id,
      appCodeId: availableApp.id,
      email: existing?.email ?? '',
    })
    const spaItemId = String(payload.installationId)
    await deps.linkSpaItem(app.id, spaItemId)

    const token = await deps.platform.getToken(payload.installationId)
    const client = deps.makeBitrixClient(payload.domain, token.accessToken)

    await deps.installers.get(deps.appCode)?.install({
      client,
      appCode: deps.appCode,
      installedAppId: app.id,
      spaItemId,
      domain: payload.domain,
      email: app.email,
      memberId: payload.memberId,
    })

    // Instalação importada do hub-core não tem application_token no platform:
    // ele só aceita o ONAPPUNINSTALL que chegar pelo handler dele.
    await deps.bindEvents(client, [
      {
        event: 'ONAPPUNINSTALL',
        handler: `${deps.platformUrl}/bitrix/events/${deps.platformAppCode}`,
      },
    ])

    logger.info({ ...log, appId: app.id }, 'platform installer: instalado')
    return { ok: true }
  } catch (error) {
    // Erro do axios leva a URL com `auth=<token>`: só nome e mensagem vão ao log.
    logger.error(
      {
        ...log,
        err:
          error instanceof Error
            ? { type: error.name, message: error.message }
            : String(error),
      },
      'platform installer: falha ao instalar',
    )
    return {
      ok: false,
      httpStatus: 503,
      code: 'install_failed',
      message: 'Falha ao configurar o app no portal. Tente novamente.',
    }
  }
}

function mismatch(detail: string): PlatformInstallResult {
  return {
    ok: false,
    httpStatus: 422,
    code: 'installation_mismatch',
    message: `Instalação divergente do platform: ${detail}.`,
  }
}
