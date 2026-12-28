import { describe, expect, it, vi } from 'vitest'
import { BitrixExternalLineGateway } from './bitrix-external-line.gateway'

const sut = (callMethod = vi.fn().mockResolvedValue({})) => ({
  callMethod,
  gateway: new BitrixExternalLineGateway(() => Promise.resolve({ callMethod })),
})

describe('BitrixExternalLineGateway', () => {
  it('registra o número com o nome da linha', async () => {
    const { gateway, callMethod } = sut()

    await gateway.register('THINKZAP-1', 'Comercial')

    expect(callMethod).toHaveBeenCalledWith('telephony.externalLine.add', {
      NUMBER: 'THINKZAP-1',
      NAME: 'Comercial',
    })
  })

  it('linha que já existe não é erro', async () => {
    const { gateway } = sut(
      vi.fn().mockRejectedValue(new Error('Line already exists')),
    )

    await expect(
      gateway.register('THINKZAP-1', 'Comercial'),
    ).resolves.toBeUndefined()
  })

  it('remove o número, e o que já não existe não é erro', async () => {
    const { gateway, callMethod } = sut(
      vi.fn().mockRejectedValue(new Error('Could not find line with number')),
    )

    await expect(gateway.unregister('THINKZAP-1')).resolves.toBeUndefined()
    expect(callMethod).toHaveBeenCalledWith('telephony.externalLine.delete', {
      NUMBER: 'THINKZAP-1',
    })
  })

  it('as outras recusas sobem', async () => {
    const { gateway } = sut(
      vi.fn().mockRejectedValue(new Error('insufficient_scope')),
    )

    await expect(gateway.register('THINKZAP-1', 'C')).rejects.toThrow(
      'insufficient_scope',
    )
  })
})
