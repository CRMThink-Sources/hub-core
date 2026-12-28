import { beforeEach, describe, expect, it, vi } from 'vitest'

const { syncRobotConnectorsMock, listSpaEntityTypesMock } = vi.hoisted(() => ({
  syncRobotConnectorsMock: vi.fn(),
  listSpaEntityTypesMock: vi.fn(),
}))

vi.mock('../application/sync-robot-connectors', () => ({
  syncThinkzapRobotConnectorOptions: syncRobotConnectorsMock,
}))

vi.mock('../application/list-spa-entity-types', () => ({
  listSpaEntityTypes: listSpaEntityTypesMock,
}))

vi.mock('@/shared/infra/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
  apiLogger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))

vi.mock('@/config/env', () => ({
  env: {
    bitrix: {
      webhookUrl: 'https://api.test/webhooks/bitrix',
      connector: {
        code: 'hubthink_thinkzap',
        name: 'ThinkZap',
        url: 'https://app.test/connector',
      },
      iframeAudio: { code: 'a', name: 'a', url: '', hash: '' },
      iframeButton: { code: 'b', name: 'b', url: '' },
      placement: { name: 'ThinkZap', url: 'https://app.test/placement' },
      calls: {
        pageUrl: 'https://app.test/bitrix/calls',
        apiUrl: 'https://api.test/api/thinkzap-calls',
      },
      robot: { code: 'r', name: 'r', handlerUrl: 'https://api.test/robot' },
      templateRobot: {
        code: 'tr',
        name: 'tr',
        handlerUrl: 'https://api.test/template-robot',
        placementUrl: 'https://app.test/bizproc/template',
      },
      buttonRobotOfficial: {
        code: 'bo',
        name: 'bo',
        handlerUrl: 'https://api.test/button-robot-official',
        placementUrl: 'https://app.test/bizproc/button-official',
      },
      buttonRobotUnofficial: {
        code: 'bu',
        name: 'bu',
        handlerUrl: 'https://api.test/button-robot-unofficial',
        placementUrl: 'https://app.test/bizproc/button-unofficial',
      },
    },
    apiUrl: 'https://api.test',
    thinkzapCallsEnabled: true,
  },
}))

import { BitrixApiError } from '@/shared/infra/clients/bitrix-api.error'
import { ThinkzapInstaller } from './thinkzap.installer'
import type { AppInstallContext } from '@/shared/domain/app-installer'

function makeContext(callMethod: ReturnType<typeof vi.fn>): AppInstallContext {
  return {
    client: { callMethod } as never,
    appCode: 'crmthink.thinkzap',
    installedAppId: 'app-1',
    spaItemId: '4242',
    domain: 'acme.bitrix24.com.br',
    email: 'admin@acme.com',
    memberId: 'member-1',
  }
}

function methodsCalled(callMethod: ReturnType<typeof vi.fn>): string[] {
  return callMethod.mock.calls.map(call => call[0] as string)
}

describe('ThinkzapInstaller', () => {
  beforeEach(() => {
    syncRobotConnectorsMock.mockReset().mockResolvedValue(undefined)
    listSpaEntityTypesMock.mockReset().mockResolvedValue([])
  })

  it('lê o estado do portal antes de registrar eventos, conector, placements e robô', async () => {
    const callMethod = vi.fn().mockResolvedValue({})

    await new ThinkzapInstaller().install(makeContext(callMethod))

    const methods = methodsCalled(callMethod)
    expect(methods[0]).toBe('event.get')
    expect(methods.slice(1, 4)).toEqual([
      'event.bind',
      'event.bind',
      'event.bind',
    ])
    expect(methods[4]).toBe('imconnector.register')
    expect(methods).toContain('placement.get')
    expect(methods).toContain('placement.bind')
    expect(methods).toContain('bizproc.robot.add')
  })

  it('registra os quatro robôs: envio livre, template e os dois de botão', async () => {
    const callMethod = vi.fn().mockResolvedValue({})

    await new ThinkzapInstaller().install(makeContext(callMethod))

    const robotCodes = callMethod.mock.calls
      .filter(call => call[0] === 'bizproc.robot.add')
      .map(call => (call[1] as { CODE: string }).CODE)

    expect(robotCodes).toEqual(['r', 'tr', 'bo', 'bu'])
  })

  it('vincula os eventos de mensagem recebida, editada e excluída', async () => {
    const callMethod = vi.fn().mockResolvedValue({})

    await new ThinkzapInstaller().install(makeContext(callMethod))

    const events = callMethod.mock.calls
      .filter(call => call[0] === 'event.bind')
      .map(call => (call[1] as { event: string }).event)

    expect(events).toEqual([
      'ONIMCONNECTORMESSAGEADD',
      'ONIMCONNECTORMESSAGEUPDATE',
      'ONIMCONNECTORMESSAGEDELETE',
      // Ligações, com a flag ligada.
      'ONEXTERNALCALLSTART',
    ])
  })

  it('sincroniza as opções do robô com o id da instalação, no fim', async () => {
    const callMethod = vi.fn().mockResolvedValue({})

    await new ThinkzapInstaller().install(makeContext(callMethod))

    expect(syncRobotConnectorsMock).toHaveBeenCalledWith('app-1')
  })

  it('não aborta quando o registro já existe no portal', async () => {
    const callMethod = vi.fn().mockImplementation((method: string) => {
      if (method !== 'imconnector.register') return Promise.resolve({})
      return Promise.reject(
        new BitrixApiError(
          method,
          'ERROR_CONNECTOR_ALREADY_EXISTS',
          'exists',
          'x',
        ),
      )
    })

    await expect(
      new ThinkzapInstaller().install(makeContext(callMethod)),
    ).resolves.toBeUndefined()
    expect(syncRobotConnectorsMock).toHaveBeenCalled()
  })

  it('aborta em erro real e não segue para os passos seguintes', async () => {
    const callMethod = vi.fn().mockImplementation((method: string) => {
      if (method !== 'imconnector.register') return Promise.resolve({})
      return Promise.reject(
        new BitrixApiError(
          method,
          'ACCESS_DENIED',
          'Access denied!',
          'Bitrix imconnector.register: Access denied!',
        ),
      )
    })

    await expect(
      new ThinkzapInstaller().install(makeContext(callMethod)),
    ).rejects.toThrow('Access denied!')
    expect(methodsCalled(callMethod)).not.toContain('bizproc.robot.add')
    expect(syncRobotConnectorsMock).not.toHaveBeenCalled()
  })

  it('aborta quando uma SPA falha por motivo real, nomeando o placement', async () => {
    listSpaEntityTypesMock.mockResolvedValue([1050])
    const callMethod = vi
      .fn()
      .mockImplementation(
        (method: string, params: Record<string, unknown>): Promise<unknown> => {
          const placement = params.PLACEMENT as string | undefined
          if (method === 'placement.bind' && placement?.includes('1050')) {
            return Promise.reject(
              new BitrixApiError(
                method,
                'ACCESS_DENIED',
                'Access denied!',
                'Bitrix placement.bind: Access denied!',
              ),
            )
          }
          return Promise.resolve({})
        },
      )

    await expect(
      new ThinkzapInstaller().install(makeContext(callMethod)),
    ).rejects.toThrow('CRM_DYNAMIC_1050_DETAIL_TAB')
    expect(syncRobotConnectorsMock).not.toHaveBeenCalled()
  })

  it('portal sem telefonia instala o app sem as ligações', async () => {
    const callMethod = vi.fn((method: string, params: unknown) => {
      const placement = (params as { PLACEMENT?: string }).PLACEMENT
      return placement === 'PAGE_BACKGROUND_WORKER'
        ? Promise.reject(new Error('insufficient_scope'))
        : Promise.resolve(method.endsWith('.get') ? [] : {})
    })

    await expect(
      new ThinkzapInstaller().install(makeContext(callMethod)),
    ).resolves.toBeUndefined()
    expect(syncRobotConnectorsMock).toHaveBeenCalled()
  })
})
