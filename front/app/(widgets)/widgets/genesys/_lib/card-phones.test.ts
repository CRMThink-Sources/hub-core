import { describe, expect, it } from 'vitest'
import {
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
