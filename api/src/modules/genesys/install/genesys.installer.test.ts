import { beforeEach, describe, expect, it, vi } from 'vitest'

const { envMock } = vi.hoisted(() => ({
  envMock: {
    genesys: {
      placement: { name: 'Ligação', url: 'https://app.test/widgets/genesys' },
      whatsappPlacement: { name: 'WhatsApp', url: '' },
      defaultRegion: 'sae1.pure.cloud',
    },
  },
}))

vi.mock('@/config/env', () => ({ env: envMock }))

vi.mock('@/shared/infra/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
  apiLogger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))

import { GenesysInstaller } from './genesys.installer'
import type { AppInstallContext } from '@/shared/domain/app-installer'
import { GENESYS_CRM_DETAIL_PLACEMENTS } from '../application/build-crm-detail-placement-bind-params'
import { GENESYS_ACTIVITY_TYPE_ID } from '../application/ensure-genesys-activity-type'

function makeContext(callMethod: ReturnType<typeof vi.fn>): AppInstallContext {
  return {
    client: { callMethod } as never,
    appCode: 'crmthink.genesys',
    installedAppId: 'app-1',
    spaItemId: '4242',
    domain: 'acme.bitrix24.com.br',
    email: 'admin@acme.com',
    memberId: 'member-1',
  }
}

function paramsOf(
  callMethod: ReturnType<typeof vi.fn>,
  method: string,
): Record<string, unknown>[] {
  return callMethod.mock.calls
    .filter(call => call[0] === method)
    .map(call => call[1] as Record<string, unknown>)
}

describe('GenesysInstaller', () => {
  beforeEach(() => {
    envMock.genesys.placement.url = 'https://app.test/widgets/genesys'
    envMock.genesys.whatsappPlacement.url = ''
  })

  it('lê o estado do portal antes de vincular os placements', async () => {
    const callMethod = vi.fn().mockResolvedValue({})

    await new GenesysInstaller().install(makeContext(callMethod))

    const methods = callMethod.mock.calls.map(call => call[0] as string)
    expect(methods[0]).toBe('placement.get')
    expect(methods).toContain('placement.bind')
  })

  it('vincula a aba nos quatro tipos de card de CRM', async () => {
    const callMethod = vi.fn().mockResolvedValue({})

    await new GenesysInstaller().install(makeContext(callMethod))

    expect(
      paramsOf(callMethod, 'placement.bind').map(p => p.PLACEMENT),
    ).toEqual([...GENESYS_CRM_DETAIL_PLACEMENTS])
  })

  // Sem `IS_CONFIGURABLE_TYPE: 'Y'`, `crm.activity.configurable.add` recusa o tipo.
  it('registra o tipo de atividade como configurável', async () => {
    const callMethod = vi.fn().mockResolvedValue({})

    await new GenesysInstaller().install(makeContext(callMethod))

    const [params] = paramsOf(callMethod, 'crm.activity.type.add')
    expect(params?.fields).toMatchObject({
      TYPE_ID: GENESYS_ACTIVITY_TYPE_ID,
      IS_CONFIGURABLE_TYPE: 'Y',
    })
  })

  it('não recria o tipo de atividade quando o portal já o tem', async () => {
    const callMethod = vi.fn().mockImplementation((method: string) => {
      if (method === 'crm.activity.type.list') {
        return Promise.resolve({
          result: [{ TYPE_ID: GENESYS_ACTIVITY_TYPE_ID }],
        })
      }
      return Promise.resolve({})
    })

    await new GenesysInstaller().install(makeContext(callMethod))

    expect(paramsOf(callMethod, 'crm.activity.type.add')).toEqual([])
  })

  // Túnel de dev troca de host; sem isso o portal fica com duas abas, uma morta.
  it('desliga a aba que aponta para host antigo do mesmo caminho', async () => {
    const callMethod = vi.fn().mockImplementation((method: string) => {
      if (method === 'placement.get') {
        return Promise.resolve({
          result: GENESYS_CRM_DETAIL_PLACEMENTS.map(placement => ({
            placement,
            handler: 'https://tunel-antigo.test/widgets/genesys',
          })),
        })
      }
      return Promise.resolve({})
    })

    await new GenesysInstaller().install(makeContext(callMethod))

    expect(paramsOf(callMethod, 'placement.unbind')).toHaveLength(
      GENESYS_CRM_DETAIL_PLACEMENTS.length,
    )
    expect(paramsOf(callMethod, 'placement.bind')).toHaveLength(
      GENESYS_CRM_DETAIL_PLACEMENTS.length,
    )
  })

  it('não desliga aba de outro app no mesmo placement', async () => {
    const callMethod = vi.fn().mockImplementation((method: string) => {
      if (method === 'placement.get') {
        return Promise.resolve({
          result: [
            {
              placement: 'CRM_DEAL_DETAIL_TAB',
              handler: 'https://outro-app.test/widgets/outra-coisa',
            },
          ],
        })
      }
      return Promise.resolve({})
    })

    await new GenesysInstaller().install(makeContext(callMethod))

    expect(paramsOf(callMethod, 'placement.unbind')).toEqual([])
  })

  it('falha antes de tocar no portal quando falta a URL do placement', async () => {
    envMock.genesys.placement.url = ''
    const callMethod = vi.fn().mockResolvedValue({})

    await expect(
      new GenesysInstaller().install(makeContext(callMethod)),
    ).rejects.toMatchObject({
      errorCode: 'genesys.config.missing_placement_url',
    })

    expect(callMethod).not.toHaveBeenCalled()
  })

  it('vincula as duas abas no mesmo placement quando há URL de WhatsApp', async () => {
    envMock.genesys.whatsappPlacement.url =
      'https://app.test/widgets/genesys/whatsapp'
    const callMethod = vi.fn().mockResolvedValue({})

    await new GenesysInstaller().install(makeContext(callMethod))

    const binds = paramsOf(callMethod, 'placement.bind')
    expect(binds).toHaveLength(GENESYS_CRM_DETAIL_PLACEMENTS.length * 2)
    expect(new Set(binds.map(p => p.TITLE))).toEqual(
      new Set(['Ligação', 'WhatsApp']),
    )
  })

  // Uma aba não pode desligar a outra: as duas são nossas e dividem o placement.
  it('não desliga a aba de ligação ao reconciliar a de WhatsApp', async () => {
    envMock.genesys.whatsappPlacement.url =
      'https://app.test/widgets/genesys/whatsapp'
    const callMethod = vi.fn().mockImplementation((method: string) => {
      if (method === 'placement.get') {
        return Promise.resolve({
          result: GENESYS_CRM_DETAIL_PLACEMENTS.map(placement => ({
            placement,
            handler: 'https://app.test/widgets/genesys',
          })),
        })
      }
      return Promise.resolve({})
    })

    await new GenesysInstaller().install(makeContext(callMethod))

    expect(paramsOf(callMethod, 'placement.unbind')).toEqual([])
    expect(paramsOf(callMethod, 'placement.bind')).toHaveLength(
      GENESYS_CRM_DETAIL_PLACEMENTS.length,
    )
  })

  it('instala a telefonia mesmo se a aba de WhatsApp falhar', async () => {
    envMock.genesys.whatsappPlacement.url =
      'https://app.test/widgets/genesys/whatsapp'
    const callMethod = vi
      .fn()
      .mockImplementation((method: string, params?: { HANDLER?: string }) => {
        if (
          method === 'placement.bind' &&
          params?.HANDLER?.endsWith('/whatsapp')
        ) {
          return Promise.reject(new Error('ERROR_PLACEMENT'))
        }
        return Promise.resolve({})
      })

    await new GenesysInstaller().install(makeContext(callMethod))

    const binds = paramsOf(callMethod, 'placement.bind')
    expect(
      binds.filter(p => p.HANDLER === 'https://app.test/widgets/genesys'),
    ).toHaveLength(GENESYS_CRM_DETAIL_PLACEMENTS.length)
    expect(paramsOf(callMethod, 'crm.activity.type.add')).toHaveLength(1)
  })

  it('renomeia a aba antiga "Genesys" sem trocar o handler', async () => {
    const callMethod = vi.fn().mockImplementation((method: string) => {
      if (method === 'placement.get') {
        return Promise.resolve({
          result: GENESYS_CRM_DETAIL_PLACEMENTS.map(placement => ({
            placement,
            handler: 'https://app.test/widgets/genesys',
            title: 'Genesys',
          })),
        })
      }
      return Promise.resolve({})
    })

    await new GenesysInstaller().install(makeContext(callMethod))

    const unbinds = paramsOf(callMethod, 'placement.unbind')
    expect(unbinds).toHaveLength(GENESYS_CRM_DETAIL_PLACEMENTS.length)
    expect(
      unbinds.every(p => p.HANDLER === 'https://app.test/widgets/genesys'),
    ).toBe(true)
    expect(paramsOf(callMethod, 'placement.bind').map(p => p.TITLE)).toEqual(
      GENESYS_CRM_DETAIL_PLACEMENTS.map(() => 'Ligação'),
    )
  })

  it('não mexe na aba quando o título já confere', async () => {
    const callMethod = vi.fn().mockImplementation((method: string) => {
      if (method === 'placement.get') {
        return Promise.resolve({
          result: GENESYS_CRM_DETAIL_PLACEMENTS.map(placement => ({
            placement,
            handler: 'https://app.test/widgets/genesys',
            title: 'Ligação',
          })),
        })
      }
      return Promise.resolve({})
    })

    await new GenesysInstaller().install(makeContext(callMethod))

    expect(paramsOf(callMethod, 'placement.unbind')).toEqual([])
    expect(paramsOf(callMethod, 'placement.bind')).toEqual([])
  })
})
