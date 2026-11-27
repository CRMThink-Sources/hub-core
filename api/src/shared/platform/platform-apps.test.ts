import { describe, expect, it } from 'vitest'
import { parseCsvList } from '@/config/env'
import { PlatformApps } from './platform-apps'
import { PlatformNotConfiguredError } from './platform.error'

function makeApps(url = 'https://platform.test') {
  return new PlatformApps({
    url,
    jwtIssuer: '',
    managedApps: ['crmthink.importsheet', 'crmthink.thinkzap'],
    apps: [
      {
        appCode: 'crmthink.importsheet',
        apiKey: 'key-is',
        webhookSecrets: ['s1', 's2'],
      },
      { appCode: 'crmthink.clicksign2', apiKey: '', webhookSecrets: [] },
    ],
  })
}

describe('PlatformApps', () => {
  it('só suporta os apps listados', () => {
    const apps = makeApps()

    expect(apps.supports('crmthink.importsheet')).toBe(true)
    expect(apps.supports('crmthink.clicksign2')).toBe(true)
    expect(apps.supports('crmthink.thinkzap')).toBe(false)
  })

  it('app sem apiKey não está configurado e não entrega cliente', () => {
    const apps = makeApps()

    expect(apps.isConfigured('crmthink.clicksign2')).toBe(false)
    expect(() => apps.client('crmthink.clicksign2')).toThrow(
      PlatformNotConfiguredError,
    )
  })

  it('sem PLATFORM_URL nenhum app está configurado', () => {
    const apps = makeApps('')

    expect(apps.isConfigured('crmthink.importsheet')).toBe(false)
    expect(() => apps.sessionVerifier('crmthink.importsheet')).toThrow(
      PlatformNotConfiguredError,
    )
  })

  it('reaproveita o mesmo cliente por app', () => {
    const apps = makeApps()

    expect(apps.client('crmthink.importsheet')).toBe(
      apps.client('crmthink.importsheet'),
    )
  })

  it('gerido = listado na flag e dentro da integração', () => {
    const apps = makeApps()

    expect(apps.isManaged('crmthink.importsheet')).toBe(true)
    expect(apps.isManaged('crmthink.clicksign2')).toBe(false)
    expect(apps.isManaged('crmthink.thinkzap')).toBe(false)
    expect(apps.managedAppCodes()).toEqual(['crmthink.importsheet'])
  })

  it('code no platform: o configurado, ou o id do hub-core', () => {
    const apps = new PlatformApps({
      url: 'https://platform.test',
      jwtIssuer: '',
      managedApps: [],
      apps: [
        {
          appCode: 'crmthink.importsheet',
          platformAppCode: 'gustavo.importsheet',
          apiKey: 'k',
          webhookSecrets: [],
        },
        { appCode: 'crmthink.clicksign2', apiKey: 'k', webhookSecrets: [] },
      ],
    })

    expect(apps.platformAppCode('crmthink.importsheet')).toBe(
      'gustavo.importsheet',
    )
    expect(apps.platformAppCode('crmthink.clicksign2')).toBe(
      'crmthink.clicksign2',
    )
  })

  it('devolve os segredos de webhook do app', () => {
    expect(makeApps().webhookSecrets('crmthink.importsheet')).toEqual([
      's1',
      's2',
    ])
  })
})

describe('parseCsvList', () => {
  it.each([
    [undefined, []],
    ['', []],
    ['a', ['a']],
    [' a , b ,, ', ['a', 'b']],
  ])('%s -> %j', (raw, expected) => {
    expect(parseCsvList(raw)).toEqual(expected)
  })
})
