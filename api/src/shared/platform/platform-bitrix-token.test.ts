import { describe, expect, it, vi } from 'vitest'
import { PlatformApps } from './platform-apps'
import { PlatformClient } from './platform-client'
import { PlatformInstallationNotLinkedError } from './platform.error'
import {
  parseInstallationId,
  resolvePlatformBitrixToken,
} from './platform-bitrix-token'
import type { PlatformToken } from './platform.types'

const IMPORTSHEET = 'crmthink.importsheet'

function makeApps(managedApps: string[] = [IMPORTSHEET]) {
  return new PlatformApps({
    url: 'https://platform.test',
    jwtIssuer: '',
    managedApps,
    apps: [{ appCode: IMPORTSHEET, apiKey: 'k', webhookSecrets: [] }],
  })
}

const token = (accessToken: string): PlatformToken => ({
  accessToken,
  expiresAt: '2099-01-01T00:00:00Z',
  domain: 'cliente.bitrix24.com.br',
  clientEndpoint: null,
})

describe('resolvePlatformBitrixToken', () => {
  it('app não gerido devolve null sem chamar o platform', async () => {
    const apps = makeApps([])
    const spy = vi.spyOn(PlatformClient.prototype, 'getToken')

    await expect(
      resolvePlatformBitrixToken(apps, {
        id: 'a1',
        appCodeId: IMPORTSHEET,
        spaId: '42',
      }),
    ).resolves.toBeNull()
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  })

  it('app gerido busca o token pelo spaId e renova pelo platform', async () => {
    const apps = makeApps()
    const client = apps.client(IMPORTSHEET)
    const getToken = vi
      .spyOn(client, 'getToken')
      .mockResolvedValue(token('atual'))
    const refreshToken = vi
      .spyOn(client, 'refreshToken')
      .mockResolvedValue(token('novo'))

    const result = await resolvePlatformBitrixToken(apps, {
      id: 'a1',
      appCodeId: IMPORTSHEET,
      spaId: '42',
    })

    expect(getToken).toHaveBeenCalledWith(42)
    expect(result?.accessToken).toBe('atual')
    await expect(result?.refresh('atual')).resolves.toBe('novo')
    expect(refreshToken).toHaveBeenCalledWith(42, 'atual')
  })

  it('app gerido sem spaId falha com erro de vínculo', async () => {
    await expect(
      resolvePlatformBitrixToken(makeApps(), {
        id: 'a1',
        appCodeId: IMPORTSHEET,
        spaId: null,
      }),
    ).rejects.toBeInstanceOf(PlatformInstallationNotLinkedError)
  })

  it('app fora da integração nunca é gerido, mesmo listado na flag', async () => {
    const apps = makeApps(['crmthink.thinkzap'])

    await expect(
      resolvePlatformBitrixToken(apps, {
        id: 'a1',
        appCodeId: 'crmthink.thinkzap',
        spaId: '42',
      }),
    ).resolves.toBeNull()
    expect(apps.managedAppCodes()).toEqual([])
  })
})

describe('parseInstallationId', () => {
  it.each([
    ['42', 42],
    [' 42 ', 42],
    ['0', null],
    ['-1', null],
    ['4.2', null],
    ['abc', null],
    ['', null],
    [null, null],
    [undefined, null],
  ])('%s -> %s', (raw, expected) => {
    expect(parseInstallationId(raw)).toBe(expected)
  })
})
