import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/infra/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import type { AppInstaller } from '@/shared/domain/app-installer'
import type { BitrixRestClient } from '@/shared/infra/clients/bitrix-rest.client'
import {
  installPlatformInstallation,
  type InstallPlatformInstallationDeps,
} from './install-platform-installation'
import { PlatformError } from './platform.error'
import type {
  PlatformInstallation,
  PlatformInstallerPayload,
} from './platform.types'

const APP = 'crmthink.clicksign2'

const payload: PlatformInstallerPayload = {
  installationId: 42,
  memberId: 'm1',
  domain: 'cliente.bitrix24.com.br',
  appCode: APP,
  isReinstall: false,
}

const installation: PlatformInstallation = {
  installationId: 42,
  appCode: APP,
  memberId: 'm1',
  domain: 'cliente.bitrix24.com.br',
  status: 'INSTALLING',
  applicationToken: null,
}

const installedApp = {
  id: 'app-1',
  domainId: 'dom-1',
  appCodeId: APP,
  email: 'admin@cliente.com',
  status: 'ACTIVE',
  installedAt: new Date(),
  updatedAt: new Date(),
}

type Deps = InstallPlatformInstallationDeps

function makeDeps() {
  const bitrix = { callMethod: vi.fn() } as unknown as BitrixRestClient
  const install = vi.fn<AppInstaller['install']>().mockResolvedValue(undefined)
  const installer: AppInstaller = { appCode: APP, install }
  const deps = {
    appCode: APP,
    platformAppCode: APP,
    platformUrl: 'https://platform.test',
    platform: {
      getInstallation: vi
        .fn<Deps['platform']['getInstallation']>()
        .mockResolvedValue(installation),
      getToken: vi.fn<Deps['platform']['getToken']>().mockResolvedValue({
        accessToken: 'tok',
        expiresAt: '2099-01-01T00:00:00Z',
        domain: payload.domain,
        clientEndpoint: null,
      }),
    },
    availableApps: {
      getById: vi.fn<Deps['availableApps']['getById']>().mockResolvedValue({
        id: APP,
        name: 'ClickSign',
        code: 'local.x',
        secret: 's',
        description: '',
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    },
    domains: {
      upsertDomain: vi
        .fn<Deps['domains']['upsertDomain']>()
        .mockResolvedValue({ id: 'dom-1', name: payload.domain } as never),
    },
    installedApps: {
      getByAppCodeAndDomainId: vi
        .fn<Deps['installedApps']['getByAppCodeAndDomainId']>()
        .mockResolvedValue(installedApp),
      upsert: vi
        .fn<Deps['installedApps']['upsert']>()
        .mockResolvedValue(installedApp),
    },
    linkSpaItem: vi.fn<Deps['linkSpaItem']>().mockResolvedValue(undefined),
    installers: { get: vi.fn().mockReturnValue(installer) },
    makeBitrixClient: vi.fn<Deps['makeBitrixClient']>().mockReturnValue(bitrix),
    bindEvents: vi.fn<Deps['bindEvents']>().mockResolvedValue(undefined),
  }
  return { deps, install, bitrix }
}

describe('installPlatformInstallation', () => {
  let ctx: ReturnType<typeof makeDeps>

  beforeEach(() => {
    ctx = makeDeps()
  })

  it('confirma no platform, grava o vínculo e roda o installer com o token do platform', async () => {
    const result = await installPlatformInstallation(ctx.deps, payload)

    expect(result).toEqual({ ok: true })
    expect(ctx.deps.platform.getInstallation).toHaveBeenCalledWith(42)
    expect(ctx.deps.domains.upsertDomain).toHaveBeenCalledWith({
      name: payload.domain,
      memberId: 'm1',
    })
    expect(ctx.deps.installedApps.upsert).toHaveBeenCalledWith({
      domainId: 'dom-1',
      appCodeId: APP,
      email: 'admin@cliente.com',
    })
    expect(ctx.deps.linkSpaItem).toHaveBeenCalledWith('app-1', '42')
    expect(ctx.deps.makeBitrixClient).toHaveBeenCalledWith(
      payload.domain,
      'tok',
    )
    expect(ctx.install).toHaveBeenCalledWith(
      expect.objectContaining({
        client: ctx.bitrix,
        installedAppId: 'app-1',
        spaItemId: '42',
      }),
    )
    expect(ctx.deps.bindEvents).toHaveBeenCalledWith(ctx.bitrix, [
      {
        event: 'ONAPPUNINSTALL',
        handler: 'https://platform.test/bitrix/events/crmthink.clicksign2',
      },
    ])
  })

  it('code do app no platform diferente do id do hub-core (dev)', async () => {
    const deps = { ...ctx.deps, platformAppCode: 'gustavo.clicksign' }

    const result = await installPlatformInstallation(deps, {
      ...payload,
      appCode: 'gustavo.clicksign',
    })

    expect(result).toEqual({ ok: true })
    expect(ctx.deps.availableApps.getById).toHaveBeenCalledWith(APP)
    expect(ctx.deps.installers.get).toHaveBeenCalledWith(APP)
    expect(ctx.deps.bindEvents).toHaveBeenCalledWith(ctx.bitrix, [
      {
        event: 'ONAPPUNINSTALL',
        handler: 'https://platform.test/bitrix/events/gustavo.clicksign',
      },
    ])
  })

  it('portal novo grava email vazio', async () => {
    ctx.deps.installedApps.getByAppCodeAndDomainId.mockResolvedValue(null)

    await installPlatformInstallation(ctx.deps, payload)

    expect(ctx.deps.installedApps.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ email: '' }),
    )
  })

  it('app sem installer registrado ainda faz o bind de desinstalação', async () => {
    ctx.deps.installers.get.mockReturnValue(undefined)

    await expect(
      installPlatformInstallation(ctx.deps, payload),
    ).resolves.toEqual({ ok: true })
    expect(ctx.deps.bindEvents).toHaveBeenCalled()
  })

  it('payload de outro app -> 422 sem consultar o platform', async () => {
    const result = await installPlatformInstallation(ctx.deps, {
      ...payload,
      appCode: 'crmthink.importsheet',
    })

    expect(result).toMatchObject({
      ok: false,
      httpStatus: 422,
      code: 'app_mismatch',
    })
    expect(ctx.deps.platform.getInstallation).not.toHaveBeenCalled()
  })

  it('instalação desconhecida no platform -> 422', async () => {
    ctx.deps.platform.getInstallation.mockRejectedValue(
      new PlatformError(404, 'INSTALLATION_NOT_FOUND', ''),
    )

    await expect(
      installPlatformInstallation(ctx.deps, payload),
    ).resolves.toMatchObject({ httpStatus: 422, code: 'unknown_installation' })
    expect(ctx.deps.domains.upsertDomain).not.toHaveBeenCalled()
  })

  it('platform fora do ar -> 503 para tentar de novo', async () => {
    ctx.deps.platform.getInstallation.mockRejectedValue(
      new PlatformError(502, 'HTTP_502', ''),
    )

    await expect(
      installPlatformInstallation(ctx.deps, payload),
    ).resolves.toMatchObject({ httpStatus: 503, code: 'platform_unavailable' })
  })

  it.each([
    [{ memberId: 'outro' }],
    [{ domain: 'outro.bitrix24.com.br' }],
    [{ status: 'UNINSTALLED' as const }],
  ])('divergência com o platform -> 422 (%j)', async override => {
    ctx.deps.platform.getInstallation.mockResolvedValue({
      ...installation,
      ...override,
    })

    await expect(
      installPlatformInstallation(ctx.deps, payload),
    ).resolves.toMatchObject({ httpStatus: 422, code: 'installation_mismatch' })
    expect(ctx.deps.domains.upsertDomain).not.toHaveBeenCalled()
  })

  it('falha no Bitrix -> 503 install_failed', async () => {
    ctx.install.mockRejectedValue(new Error('bitrix fora'))

    await expect(
      installPlatformInstallation(ctx.deps, payload),
    ).resolves.toMatchObject({ httpStatus: 503, code: 'install_failed' })
  })
})
