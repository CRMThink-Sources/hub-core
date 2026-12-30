import { describe, expect, it } from 'vitest'
import {
  finishStatusCode,
  markDialed,
  ownerTypeIdOf,
  parseCallCardOptions,
  wasDialed,
} from './call-card'

describe('parseCallCardOptions', () => {
  it('lê a ligação de saída com a entidade pelo nome', () => {
    expect(
      parseCallCardOptions({
        CALL_ID: 'externalCall.abc',
        PHONE_NUMBER: '+5511972342616',
        CALL_DIRECTION: 'outcoming',
        CRM_ENTITY_TYPE: 'CONTACT',
        CRM_ENTITY_ID: '797',
      }),
    ).toEqual({
      callId: 'externalCall.abc',
      phone: '+5511972342616',
      outgoing: true,
      ownerTypeId: 3,
      ownerId: '797',
    })
  })

  it('aceita o tipo numérico e entrada', () => {
    expect(
      parseCallCardOptions({
        CALL_ID: 'c',
        PHONE_NUMBER: '555',
        CALL_DIRECTION: 'incoming',
        CRM_ENTITY_TYPE: '1',
        CRM_ENTITY_ID: '9',
      }),
    ).toMatchObject({ outgoing: false, ownerTypeId: 1, ownerId: '9' })
  })

  it('sem entidade no CRM, não inventa dono', () => {
    expect(
      parseCallCardOptions({
        CALL_ID: 'c',
        PHONE_NUMBER: '555',
        CRM_ENTITY_TYPE: '',
        CRM_ENTITY_ID: '0',
      }),
    ).toMatchObject({ ownerTypeId: null, ownerId: null })
  })

  it('sem CALL_ID ou número, não é card de chamada', () => {
    expect(parseCallCardOptions({ PHONE_NUMBER: '555' })).toBeNull()
    expect(parseCallCardOptions({ CALL_ID: 'c' })).toBeNull()
  })
})

describe('ownerTypeIdOf', () => {
  it('desconhecido vira null', () => {
    expect(ownerTypeIdOf('QUOTE')).toBeNull()
    expect(ownerTypeIdOf('0')).toBeNull()
    expect(ownerTypeIdOf(undefined)).toBeNull()
  })
})

describe('finishStatusCode', () => {
  it('atendida 200, não atendida 304', () => {
    expect(finishStatusCode(true)).toBe('200')
    expect(finishStatusCode(false)).toBe('304')
  })
})

describe('marca de discagem', () => {
  it('a mesma ligação não disca duas vezes', () => {
    const data = new Map<string, string>()
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    } as unknown as Storage

    expect(wasDialed(storage, 'c1')).toBe(false)
    markDialed(storage, 'c1')
    expect(wasDialed(storage, 'c1')).toBe(true)
    expect(wasDialed(storage, 'c2')).toBe(false)
  })
})
