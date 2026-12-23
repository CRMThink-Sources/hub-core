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
    await this.call(
      'telephony.externalLine.add',
      { NUMBER: number, NAME: name },
      /line already exists/i,
    )
  }

  async unregister(number: string): Promise<void> {
    await this.call(
      'telephony.externalLine.delete',
      { NUMBER: number },
      /could not find line/i,
    )
  }

  /** O Bitrix não dá código próprio: o "já está como pedido" é o texto. */
  private async call(
    method: string,
    params: Record<string, unknown>,
    done: RegExp,
  ): Promise<void> {
    const client = await this.makeClient()
    try {
      await client.callMethod(method, params)
    } catch (error) {
      const description = (error as { description?: string }).description
      const text = `${description ?? ''} ${(error as Error).message}`
      if (!done.test(text)) throw error
    }
  }
}
