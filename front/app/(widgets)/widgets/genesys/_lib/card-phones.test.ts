import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  fetchCardPhones,
  formatPhone,
  isSameNumber,
  matchesCardPhone,
  toDialable,
} from './card-phones'

describe('toDialable', () => {
  it.each([
    ['(47) 99123-4567', '+5547991234567'],
    ['(047) 99123-4567', '+5547991234567'],
    ['047991234567', '+5547991234567'],
    ['5547991234567', '+5547991234567'],
    ['005547991234567', '+5547991234567'],
    ['+1 415 555 0100', '+14155550100'],
  ])('%s → %s', (raw, expected) => {
    expect(toDialable(raw)).toBe(expected)
  })
})

describe('isSameNumber', () => {
  it('reconhece o número com zero de longa distância', () => {
    expect(isSameNumber('(047) 99123-4567', 'tel:+5547991234567')).toBe(true)
  })
})

describe('formatPhone', () => {
  it('formata número com zero de longa distância', () => {
    expect(formatPhone('047 99123-4567')).toBe('(47) 99123-4567')
  })
})

describe('matchesCardPhone', () => {
  const phones = [
    { value: '(47) 99123-4567', type: 'MOBILE' },
    { value: '47 3333-0000', type: 'WORK' },
  ]

  it('aceita quando algum endereço da ligação é telefone do card', () => {
    expect(matchesCardPhone(phones, [null, 'tel:+554733330000'])).toBe(true)
  })

  // Ligação da fila de outro cliente não pode cair neste card.
  it('recusa número que não é do card', () => {
    expect(matchesCardPhone(phones, ['+5511988887777', undefined])).toBe(false)
  })

  it('recusa quando o card não tem telefone', () => {
    expect(matchesCardPhone([], ['+5547991234567'])).toBe(false)
  })
})

type Rows = Record<string, unknown>

function stubBx24(rows: Rows) {
  vi.stubGlobal('window', {
    BX24: {
      callMethod: (
        method: string,
        params: { id: string },
        cb: (r: { error: () => boolean; data: () => unknown }) => void,
      ) => {
        const key = `${method}:${params.id}`
        cb({ error: () => !(key in rows), data: () => rows[key] })
      },
    },
  })
}

describe('fetchCardPhones', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('negócio: soma todos os contatos vinculados e a empresa', async () => {
    stubBx24({
      'crm.deal.get:7': { CONTACT_ID: '5', COMPANY_ID: '3' },
      'crm.deal.contact.items.get:7': [{ CONTACT_ID: 5 }, { CONTACT_ID: 9 }],
      'crm.contact.get:5': { NAME: 'Ana', PHONE: [{ VALUE: '47 99111-1111' }] },
      'crm.contact.get:9': { NAME: 'Bia', PHONE: [{ VALUE: '47 99222-2222' }] },
      'crm.company.get:3': {
        TITLE: 'ACME',
        PHONE: [{ VALUE: '47 3333-3333' }],
      },
    })

    const phones = await fetchCardPhones(2, '7')

    expect(phones.map(p => [p.value, p.owner])).toEqual([
      ['47 99111-1111', 'Ana'],
      ['47 99222-2222', 'Bia'],
      ['47 3333-3333', 'ACME'],
    ])
  })

  it('lead: telefone próprio mais o do contato vinculado', async () => {
    stubBx24({
      'crm.lead.get:4': {
        PHONE: [{ VALUE: '47 99000-0000' }],
        CONTACT_ID: '5',
      },
      'crm.lead.contact.items.get:4': [{ CONTACT_ID: 5 }],
      'crm.contact.get:5': { NAME: 'Ana', PHONE: [{ VALUE: '47 99111-1111' }] },
    })

    const phones = await fetchCardPhones(1, '4')

    expect(phones.map(p => [p.value, p.owner])).toEqual([
      ['47 99000-0000', undefined],
      ['47 99111-1111', 'Ana'],
    ])
  })

  it('vínculo negado: usa o contato principal do card', async () => {
    stubBx24({
      'crm.deal.get:7': { CONTACT_ID: '5' },
      'crm.contact.get:5': { NAME: 'Ana', PHONE: [{ VALUE: '47 99111-1111' }] },
    })

    const phones = await fetchCardPhones(2, '7')

    expect(phones.map(p => p.value)).toEqual(['47 99111-1111'])
  })
})
