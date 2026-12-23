import type { CallLineRegistrar } from '@/modules/thinkzap/application/update-line-settings'
import type { BitrixClient } from '@/shared/infra/clients/bitrix.client'

/**
 * O cliente é criado só na hora do uso: salvar os demais ajustes não pode
 * depender da credencial do portal.
 */
export class BitrixExternalLineGateway implements CallLineRegistrar {
  constructor(
    private readonly makeClient: () => Promise<
      Pick<BitrixClient, 'callMethod'>
    >,
  ) {}

  async register(number: string, name: string): Promise<void> {
    const client = await this.makeClient()
    try {
      await client.callMethod('telephony.externalLine.add', {
        NUMBER: number,
        NAME: name,
      })
    } catch (error) {
      // Sem código próprio no Bitrix: a repetição só se reconhece pelo texto.
      const description = (error as { description?: string }).description
      const text = `${description ?? ''} ${(error as Error).message}`
      if (!/line already exists/i.test(text)) throw error
    }
  }
}
