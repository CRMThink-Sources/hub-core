import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UpdateLineSettings } from './update-line-settings'
import { DEFAULT_CONNECTOR_SETTINGS } from '@/modules/thinkzap/domain/value-objects/connector-settings'
import type { SubscriptionItem } from '@/modules/application/domain/entities/subscription-item'

const { apiLogger } = vi.hoisted(() => ({
  apiLogger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))

vi.mock('@/shared/infra/logger', () => ({ apiLogger }))

const item = (settings = DEFAULT_CONNECTOR_SETTINGS): SubscriptionItem => ({
  id: 'i1',
  name: 'Linha i1',
  subscription: 'sub-1',
  status: 'active',
  settings: { ...settings },
  vinculatedChannel: null,
  metadata: {
    provider: 'ZAPI',
    zApiInstanceId: 'Z-1',
    zApiInstanceToken: 'TOKEN-SECRETO',
  },
})

/** A mesma linha, do provider oficial: nome no item e sem espelho remoto. */
const oficial = (settings = DEFAULT_CONNECTOR_SETTINGS): SubscriptionItem => ({
  ...item(settings),
  metadata: { provider: 'HUBMESSAGE', hubmessageChannelId: 'CH-1' },
})

function makeSut(current = DEFAULT_CONNECTOR_SETTINGS) {
  const rename = { execute: vi.fn().mockResolvedValue(undefined) }
  const updateSubscriptionItem = vi.fn().mockResolvedValue(item(current))
  const notifySentByMe = {
    updateNotifySentByMe: vi.fn().mockResolvedValue(undefined),
  }

  const callLines = {
    register: vi.fn().mockResolvedValue(undefined),
    unregister: vi.fn().mockResolvedValue(undefined),
  }

  const callBindings = { install: vi.fn().mockResolvedValue(undefined) }

  const useCase = new UpdateLineSettings(
    rename as never,
    { updateSubscriptionItem } as never,
    notifySentByMe,
    callLines,
    callBindings,
  )

  return {
    callBindings,
    callLines,
    rename,
    updateSubscriptionItem,
    notifySentByMe,
    execute: (
      patch: Parameters<typeof useCase.execute>[0] extends never
        ? never
        : Partial<Parameters<typeof useCase.execute>[0]>,
    ) =>
      useCase.execute({
        item: item(current),
        zApiInstanceId: 'Z-1',
        zApiInstanceToken: 'TOKEN-SECRETO',
        domainName: 'acme.bitrix24.com.br',
        appId: 'installed-1',
        ...patch,
      } as Parameters<typeof useCase.execute>[0]),
  }
}

describe('UpdateLineSettings', () => {
  beforeEach(() => vi.clearAllMocks())

  it('grava os dois toggles numa escrita só, no item da SPA', async () => {
    const sut = makeSut()

    await sut.execute({ settings: { prefixOperatorNameEnabled: true } })

    expect(sut.updateSubscriptionItem).toHaveBeenCalledTimes(1)
    expect(sut.updateSubscriptionItem).toHaveBeenCalledWith('i1', {
      settings: {
        ...DEFAULT_CONNECTOR_SETTINGS,
        prefixOperatorNameEnabled: true,
      },
    })
  })

  it('faz merge sobre o valor atual do item em vez de gravar o patch', async () => {
    const current = {
      ...DEFAULT_CONNECTOR_SETTINGS,
      widgetOpenChannelEnabled: true,
    }
    const sut = makeSut(current)

    await sut.execute({ settings: { prefixOperatorNameEnabled: true } })

    expect(sut.updateSubscriptionItem).toHaveBeenCalledWith('i1', {
      settings: { ...current, prefixOperatorNameEnabled: true },
    })
  })

  describe('nome da linha', () => {
    it('grava o nome no item e espelha na Z-API com o prefixo do host', async () => {
      const sut = makeSut()

      await sut.execute({ name: 'Comercial' })

      expect(sut.updateSubscriptionItem).toHaveBeenCalledWith('i1', {
        name: 'Comercial',
      })
      expect(sut.rename.execute).toHaveBeenCalledWith({
        zApiInstanceId: 'Z-1',
        zApiInstanceToken: 'TOKEN-SECRETO',
        domainName: 'acme.bitrix24.com.br',
        name: 'Comercial',
      })
    })

    it('grava apenas o nome quando o patch não traz settings', async () => {
      const sut = makeSut()

      await sut.execute({ name: 'Comercial' })

      expect(sut.updateSubscriptionItem).toHaveBeenCalledTimes(1)
      expect(sut.updateSubscriptionItem).toHaveBeenCalledWith('i1', {
        name: 'Comercial',
      })
    })

    /**
     * O nome já está gravado onde o produto lê. Falhar aqui deixaria o cliente sem
     * renomear a própria linha por causa do painel de um terceiro.
     */
    it('conclui com sucesso quando o espelho na Z-API falha', async () => {
      const sut = makeSut()
      sut.rename.execute.mockRejectedValue(new Error('z-api fora do ar'))

      await expect(sut.execute({ name: 'Comercial' })).resolves.toBeUndefined()

      expect(sut.updateSubscriptionItem).toHaveBeenCalledWith('i1', {
        name: 'Comercial',
      })
      expect(apiLogger.warn).toHaveBeenCalledWith(
        expect.objectContaining({
          subscriptionItemId: 'i1',
          zApiInstanceId: 'Z-1',
          name: 'Comercial',
        }),
        expect.stringContaining('espelhado'),
      )
    })

    it('não espelha quando a gravação no item falha', async () => {
      const sut = makeSut()
      sut.updateSubscriptionItem.mockRejectedValue(new Error('bitrix fora'))

      await expect(sut.execute({ name: 'Comercial' })).rejects.toThrow(
        'bitrix fora',
      )

      expect(sut.rename.execute).not.toHaveBeenCalled()
    })

    it('grava o nome da linha oficial no item, sem chamar provider nenhum', async () => {
      const sut = makeSut()

      await sut.execute({ item: oficial(), name: 'Oficial Vendas' })

      expect(sut.updateSubscriptionItem).toHaveBeenCalledWith('i1', {
        name: 'Oficial Vendas',
      })
      expect(sut.rename.execute).not.toHaveBeenCalled()
    })
  })

  /**
   * Gravar settings **não sai da SPA**.
   *
   * Havia aqui três testes de bind/unbind no Bitrix: os toggles de sincronização de
   * edição e exclusão de mensagem tocavam o portal do cliente antes de persistir.
   * As duas sincronizações foram descontinuadas, e os toggles que restam são só
   * nossos — não há mais efeito colateral a cobrir.
   */
  it('gravar settings não toca o Bitrix', async () => {
    const sut = makeSut()

    await sut.execute({ settings: { prefixOperatorNameEnabled: true } })

    expect(sut.updateSubscriptionItem).toHaveBeenCalledWith('i1', {
      settings: {
        ...DEFAULT_CONNECTOR_SETTINGS,
        prefixOperatorNameEnabled: true,
        widgetOpenChannelEnabled: false,
      },
    })
  })

  it('não grava nada quando o patch de settings vem vazio', async () => {
    const sut = makeSut()

    await sut.execute({ settings: {} })

    expect(sut.updateSubscriptionItem).not.toHaveBeenCalled()
  })

  describe('limite diário', () => {
    it('ativa o limite de 300 na linha não oficial', async () => {
      const sut = makeSut()

      await sut.execute({
        settings: { dailyLimitEnabled: true, dailyLimit: 300 },
      })

      expect(sut.updateSubscriptionItem).toHaveBeenCalledWith('i1', {
        settings: {
          ...DEFAULT_CONNECTOR_SETTINGS,
          dailyLimitEnabled: true,
          dailyLimit: 300,
        },
      })
    })

    it('recusa limite 0 e não grava nada, nem o nome', async () => {
      const sut = makeSut()

      await expect(
        sut.execute({
          name: 'Novo nome',
          settings: { dailyLimitEnabled: true, dailyLimit: 0 },
        }),
      ).rejects.toMatchObject({
        errorCode: 'thinkzap.line.daily_limit_invalid',
      })
      expect(sut.updateSubscriptionItem).not.toHaveBeenCalled()
      expect(sut.rename.execute).not.toHaveBeenCalled()
    })

    it('recusa ligar o toggle sem limite gravado nem enviado', async () => {
      const sut = makeSut()

      await expect(
        sut.execute({ settings: { dailyLimitEnabled: true } }),
      ).rejects.toMatchObject({
        errorCode: 'thinkzap.line.daily_limit_invalid',
      })
    })

    it('aceita ligar o toggle quando a linha já tem limite gravado', async () => {
      const current = { ...DEFAULT_CONNECTOR_SETTINGS, dailyLimit: 250 }
      const sut = makeSut(current)

      await sut.execute({ settings: { dailyLimitEnabled: true } })

      expect(sut.updateSubscriptionItem).toHaveBeenCalledWith('i1', {
        settings: { ...current, dailyLimitEnabled: true },
      })
    })

    it('desligar mantém o valor gravado', async () => {
      const current = {
        ...DEFAULT_CONNECTOR_SETTINGS,
        dailyLimitEnabled: true,
        dailyLimit: 300,
      }
      const sut = makeSut(current)

      await sut.execute({ settings: { dailyLimitEnabled: false } })

      expect(sut.updateSubscriptionItem).toHaveBeenCalledWith('i1', {
        settings: { ...current, dailyLimitEnabled: false },
      })
    })

    it('recusa o limite na linha oficial', async () => {
      const sut = makeSut()

      await expect(
        sut.execute({
          item: oficial(),
          settings: { dailyLimitEnabled: true, dailyLimit: 300 },
        }),
      ).rejects.toMatchObject({
        errorCode: 'thinkzap.line.daily_limit_invalid',
      })
      expect(sut.updateSubscriptionItem).not.toHaveBeenCalled()
    })
  })

  describe('cadência', () => {
    const ativar = {
      cadenceEnabled: true,
      cadenceMaxMessages: 20,
      cadenceWindowMinutes: 1,
    }

    it('ativa N = 20 e D = 1 na linha não oficial', async () => {
      const sut = makeSut()

      await sut.execute({ settings: ativar, cadenceAvailable: true })

      expect(sut.updateSubscriptionItem).toHaveBeenCalledWith('i1', {
        settings: { ...DEFAULT_CONNECTOR_SETTINGS, ...ativar },
      })
    })

    it('recusa N = 0 e não grava nada, nem o nome', async () => {
      const sut = makeSut()

      await expect(
        sut.execute({
          name: 'Novo nome',
          settings: { ...ativar, cadenceMaxMessages: 0 },
          cadenceAvailable: true,
        }),
      ).rejects.toMatchObject({ errorCode: 'thinkzap.line.cadence_invalid' })
      expect(sut.updateSubscriptionItem).not.toHaveBeenCalled()
      expect(sut.rename.execute).not.toHaveBeenCalled()
    })

    it('recusa pausa ligada sem duração', async () => {
      const sut = makeSut()

      await expect(
        sut.execute({
          settings: { ...ativar, cadencePauseEnabled: true },
          cadenceAvailable: true,
        }),
      ).rejects.toMatchObject({ errorCode: 'thinkzap.line.cadence_invalid' })
    })

    it('aceita ligar o toggle quando a linha já tem N e D gravados', async () => {
      const current = {
        ...DEFAULT_CONNECTOR_SETTINGS,
        cadenceMaxMessages: 10,
        cadenceWindowMinutes: 2,
      }
      const sut = makeSut(current)

      await sut.execute({
        settings: { cadenceEnabled: true },
        cadenceAvailable: true,
      })

      expect(sut.updateSubscriptionItem).toHaveBeenCalledWith('i1', {
        settings: { ...current, cadenceEnabled: true },
      })
    })

    it('recusa a cadência na linha oficial', async () => {
      const sut = makeSut()

      await expect(
        sut.execute({
          item: oficial(),
          settings: ativar,
          cadenceAvailable: true,
        }),
      ).rejects.toMatchObject({ errorCode: 'thinkzap.line.cadence_invalid' })
      expect(sut.updateSubscriptionItem).not.toHaveBeenCalled()
    })

    it('sem a flag, recusa ativar com cadence_unavailable', async () => {
      const sut = makeSut()

      await expect(sut.execute({ settings: ativar })).rejects.toMatchObject({
        errorCode: 'thinkzap.line.cadence_unavailable',
      })
      expect(sut.updateSubscriptionItem).not.toHaveBeenCalled()
    })

    it('sem a flag, desligar continua permitido', async () => {
      const current = { ...DEFAULT_CONNECTOR_SETTINGS, ...ativar }
      const sut = makeSut(current)

      await sut.execute({ settings: { cadenceEnabled: false } })

      expect(sut.updateSubscriptionItem).toHaveBeenCalledWith('i1', {
        settings: { ...current, cadenceEnabled: false },
      })
    })
  })
})

describe('UpdateLineSettings (espelhamento do aparelho)', () => {
  it('ligar chama a Z-API antes de gravar e grava o toggle', async () => {
    const sut = makeSut()

    await sut.execute({ settings: { deviceMessageMirrorEnabled: true } })

    expect(sut.notifySentByMe.updateNotifySentByMe).toHaveBeenCalledWith(
      'Z-1',
      'TOKEN-SECRETO',
      true,
    )
    expect(
      sut.notifySentByMe.updateNotifySentByMe.mock.invocationCallOrder[0],
    ).toBeLessThan(sut.updateSubscriptionItem.mock.invocationCallOrder[0]!)
    const [, written] = sut.updateSubscriptionItem.mock.calls[0] as [
      string,
      { settings: { deviceMessageMirrorEnabled: boolean } },
    ]
    expect(written.settings.deviceMessageMirrorEnabled).toBe(true)
  })

  it('desligar desativa a notificação na Z-API', async () => {
    const sut = makeSut({
      ...DEFAULT_CONNECTOR_SETTINGS,
      deviceMessageMirrorEnabled: true,
    })

    await sut.execute({ settings: { deviceMessageMirrorEnabled: false } })

    expect(sut.notifySentByMe.updateNotifySentByMe).toHaveBeenCalledWith(
      'Z-1',
      'TOKEN-SECRETO',
      false,
    )
  })

  it('falha na Z-API não grava nada, nem o nome', async () => {
    const sut = makeSut()
    sut.notifySentByMe.updateNotifySentByMe.mockRejectedValueOnce(
      Object.assign(new Error('z-api fora'), {
        errorCode: 'thinkzap.zapi.notify_sent_by_me_failed',
      }),
    )

    await expect(
      sut.execute({
        name: 'Novo nome',
        settings: { deviceMessageMirrorEnabled: true },
      }),
    ).rejects.toMatchObject({
      errorCode: 'thinkzap.zapi.notify_sent_by_me_failed',
    })

    expect(sut.updateSubscriptionItem).not.toHaveBeenCalled()
    expect(sut.rename.execute).not.toHaveBeenCalled()
  })

  it('salvar só o nome não chama a Z-API', async () => {
    const sut = makeSut()

    await sut.execute({ name: 'Outro nome' })

    expect(sut.notifySentByMe.updateNotifySentByMe).not.toHaveBeenCalled()
  })

  it('reenviar o mesmo valor não chama a Z-API', async () => {
    const sut = makeSut({
      ...DEFAULT_CONNECTOR_SETTINGS,
      deviceMessageMirrorEnabled: true,
    })

    await sut.execute({ settings: { deviceMessageMirrorEnabled: true } })

    expect(sut.notifySentByMe.updateNotifySentByMe).not.toHaveBeenCalled()
  })

  it('recusa o toggle na linha oficial sem gravar nada', async () => {
    const sut = makeSut()

    await expect(
      sut.execute({
        item: oficial(),
        settings: { deviceMessageMirrorEnabled: true },
      }),
    ).rejects.toMatchObject({ errorCode: 'thinkzap.line.provider_unsupported' })

    expect(sut.notifySentByMe.updateNotifySentByMe).not.toHaveBeenCalled()
    expect(sut.updateSubscriptionItem).not.toHaveBeenCalled()
  })
})

describe('UpdateLineSettings: ligações', () => {
  const ativar = { callsEnabled: true, callAgentUserIds: ['7'] }

  it('grava as ligações ativadas com os atendentes', async () => {
    const sut = makeSut()

    await sut.execute({ settings: ativar, callsAvailable: true })

    expect(sut.updateSubscriptionItem).toHaveBeenCalledWith('i1', {
      settings: { ...DEFAULT_CONNECTOR_SETTINGS, ...ativar },
    })
  })

  it('registra a linha no Bitrix como número de saída', async () => {
    const sut = makeSut()

    await sut.execute({ settings: ativar, callsAvailable: true })

    expect(sut.callLines.register).toHaveBeenCalledWith(
      'THINKZAP-i1',
      'Linha i1',
    )
  })

  it('Bitrix recusando o registro, nada é gravado', async () => {
    const sut = makeSut()
    sut.callLines.register.mockRejectedValue(new Error('insufficient_scope'))

    await expect(
      sut.execute({ name: 'Novo', settings: ativar, callsAvailable: true }),
    ).rejects.toMatchObject({
      errorCode: 'thinkzap.line.calls_registration_failed',
    })
    expect(sut.updateSubscriptionItem).not.toHaveBeenCalled()
    expect(sut.rename.execute).not.toHaveBeenCalled()
  })

  it('instala no portal a página de fundo, a aba e o evento', async () => {
    const sut = makeSut()

    await sut.execute({ settings: ativar, callsAvailable: true })

    expect(sut.callBindings.install).toHaveBeenCalledTimes(1)
  })

  it('Bitrix recusando a instalação, nada é gravado', async () => {
    const sut = makeSut()
    sut.callBindings.install.mockRejectedValue(new Error('insufficient_scope'))

    await expect(
      sut.execute({ name: 'Novo', settings: ativar, callsAvailable: true }),
    ).rejects.toMatchObject({
      errorCode: 'thinkzap.line.calls_registration_failed',
    })
    expect(sut.updateSubscriptionItem).not.toHaveBeenCalled()
    expect(sut.rename.execute).not.toHaveBeenCalled()
  })

  it('desativar não mexe no que foi instalado no portal', async () => {
    const sut = makeSut({ ...DEFAULT_CONNECTOR_SETTINGS, ...ativar })

    await sut.execute({ settings: { callsEnabled: false } })

    expect(sut.callBindings.install).not.toHaveBeenCalled()
  })

  it('ajuste sem relação com ligações não toca na telefonia', async () => {
    const sut = makeSut({ ...DEFAULT_CONNECTOR_SETTINGS, ...ativar })

    await sut.execute({ settings: { widgetOpenChannelEnabled: true } })

    expect(sut.callLines.register).not.toHaveBeenCalled()
    expect(sut.callBindings.install).not.toHaveBeenCalled()
  })

  it('desativar tira a linha dos números de saída', async () => {
    const sut = makeSut({ ...DEFAULT_CONNECTOR_SETTINGS, ...ativar })

    await sut.execute({ settings: { callsEnabled: false } })

    expect(sut.callLines.unregister).toHaveBeenCalledWith('THINKZAP-i1')
  })

  it('falha ao remover não impede desativar', async () => {
    const sut = makeSut({ ...DEFAULT_CONNECTOR_SETTINGS, ...ativar })
    sut.callLines.unregister.mockRejectedValue(new Error('fora do ar'))

    await sut.execute({ settings: { callsEnabled: false } })

    expect(sut.updateSubscriptionItem).toHaveBeenCalled()
  })

  it('quem nunca ativou não mexe na telefonia ao salvar desligado', async () => {
    const sut = makeSut()

    await sut.execute({ settings: { callsEnabled: false } })

    expect(sut.callLines.unregister).not.toHaveBeenCalled()
  })

  it('recusa ativar sem atendente', async () => {
    const sut = makeSut()

    await expect(
      sut.execute({ settings: { callsEnabled: true }, callsAvailable: true }),
    ).rejects.toMatchObject({
      errorCode: 'thinkzap.line.calls_without_agent',
    })
    expect(sut.updateSubscriptionItem).not.toHaveBeenCalled()
  })

  it('recusa linha oficial', async () => {
    const sut = makeSut()

    await expect(
      sut.execute({
        item: oficial(),
        settings: ativar,
        callsAvailable: true,
      }),
    ).rejects.toMatchObject({
      errorCode: 'thinkzap.line.provider_unsupported',
    })
    expect(sut.updateSubscriptionItem).not.toHaveBeenCalled()
  })

  it('sem o ambiente habilitado, recusa ativar', async () => {
    const sut = makeSut()

    await expect(sut.execute({ settings: ativar })).rejects.toMatchObject({
      errorCode: 'thinkzap.line.calls_unavailable',
    })
    expect(sut.callLines.register).not.toHaveBeenCalled()
    expect(sut.updateSubscriptionItem).not.toHaveBeenCalled()
  })

  it('sem o ambiente habilitado, desligar continua permitido', async () => {
    const current = { ...DEFAULT_CONNECTOR_SETTINGS, ...ativar }
    const sut = makeSut(current)

    await sut.execute({ settings: { callsEnabled: false } })

    expect(sut.updateSubscriptionItem).toHaveBeenCalledWith('i1', {
      settings: { ...current, callsEnabled: false },
    })
  })
})

describe('notificação de enviadas (espelhamento OU ligações)', () => {
  const base = DEFAULT_CONNECTOR_SETTINGS
  const chamadas = { callsEnabled: true, callAgentUserIds: ['7'] }
  const run = async (current: typeof base, settings: Partial<typeof base>) => {
    const sut = makeSut(current)
    await sut.execute({
      item: item(current),
      settings,
      callsAvailable: true,
    })
    return sut.notifySentByMe.updateNotifySentByMe
  }

  it('ligar as ligações liga a notificação', async () => {
    const notify = await run(base, chamadas)

    expect(notify).toHaveBeenCalledWith('Z-1', 'TOKEN-SECRETO', true)
  })

  it('linha ativada antes desta mudança é corrigida ao ligar a gravação', async () => {
    const notify = await run(
      { ...base, ...chamadas },
      { callRecordingEnabled: true },
    )

    expect(notify).toHaveBeenCalledWith('Z-1', 'TOKEN-SECRETO', true)
  })

  it('desligar o espelhamento com ligações ativas não desliga', async () => {
    const notify = await run(
      { ...base, ...chamadas, deviceMessageMirrorEnabled: true },
      { deviceMessageMirrorEnabled: false },
    )

    expect(notify).not.toHaveBeenCalled()
  })

  it('desligar as ligações com espelhamento ativo não desliga', async () => {
    const notify = await run(
      { ...base, ...chamadas, deviceMessageMirrorEnabled: true },
      { callsEnabled: false },
    )

    expect(notify).not.toHaveBeenCalled()
  })

  it('sem nenhum dos dois, desliga', async () => {
    const notify = await run({ ...base, ...chamadas }, { callsEnabled: false })

    expect(notify).toHaveBeenCalledWith('Z-1', 'TOKEN-SECRETO', false)
  })

  it('a Z-API recusando, a ligação não é ativada', async () => {
    const sut = makeSut()
    sut.notifySentByMe.updateNotifySentByMe.mockRejectedValue(new Error('x'))

    await expect(
      sut.execute({ item: item(), settings: chamadas, callsAvailable: true }),
    ).rejects.toThrow('x')
    expect(sut.updateSubscriptionItem).not.toHaveBeenCalled()
  })
})
