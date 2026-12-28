import type {
  CallCrmEntity,
  TelephonyGateway,
} from '@/modules/thinkzap/application/calls/call-telephony'
import type { BitrixRestClient } from '@/shared/infra/clients/bitrix-rest.client'

const ENTITY_TYPES = ['CONTACT', 'COMPANY', 'LEAD'] as const

export class BitrixTelephonyGateway implements TelephonyGateway {
  constructor(private readonly client: Pick<BitrixRestClient, 'callMethod'>) {}

  async findCrmEntity(phones: string[]): Promise<CallCrmEntity | null> {
    for (const phone of phones) {
      const found = (await this.client.callMethod('crm.duplicate.findbycomm', {
        type: 'PHONE',
        values: [phone],
      })) as Partial<Record<CallCrmEntity['type'], number[]>> | null

      for (const type of ENTITY_TYPES) {
        const id = found?.[type]?.[0]
        if (id) return { type, id: Number(id) }
      }
    }
    return null
  }

  async register(
    input: Parameters<TelephonyGateway['register']>[0],
  ): Promise<string> {
    const result = (await this.client.callMethod(
      'telephony.externalCall.register',
      {
        USER_ID: input.userId,
        PHONE_NUMBER: input.phone,
        TYPE: 2,
        SHOW: 1,
        CRM_CREATE: 0,
        LINE_NUMBER: input.lineNumber,
        ...(input.entity && {
          CRM_ENTITY_TYPE: input.entity.type,
          CRM_ENTITY_ID: input.entity.id,
        }),
      },
    )) as { CALL_ID?: string } | null

    if (!result?.CALL_ID) throw new Error('Bitrix registrou sem CALL_ID')
    return result.CALL_ID
  }

  async show(bitrixCallId: string, userId: string): Promise<void> {
    await this.client.callMethod('telephony.externalCall.show', {
      CALL_ID: bitrixCallId,
      USER_ID: userId,
    })
  }

  async hide(bitrixCallId: string, userIds: string[]): Promise<void> {
    await this.client.callMethod('telephony.externalCall.hide', {
      CALL_ID: bitrixCallId,
      USER_ID: userIds,
    })
  }

  /** O Bitrix baixa o arquivo; repetir substitui a gravação anterior. */
  async attachRecord(bitrixCallId: string, url: string): Promise<void> {
    await this.client.callMethod('telephony.externalCall.attachRecord', {
      CALL_ID: bitrixCallId,
      RECORD_URL: url,
    })
  }

  async finish(
    input: Parameters<TelephonyGateway['finish']>[0],
  ): Promise<void> {
    await this.client.callMethod('telephony.externalCall.finish', {
      CALL_ID: input.bitrixCallId,
      USER_ID: input.userId,
      DURATION: input.duration,
      STATUS_CODE: input.statusCode,
    })
  }
}
