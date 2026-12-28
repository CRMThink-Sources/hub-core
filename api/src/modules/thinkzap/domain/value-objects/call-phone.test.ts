import { describe, expect, it } from 'vitest'
import { callPhoneVariants } from './call-phone'

describe('callPhoneVariants', () => {
  it('põe o nono dígito primeiro quando o WhatsApp entrega sem ele', () => {
    expect(callPhoneVariants('554388092447@s.whatsapp.net')).toEqual([
      '+5543988092447',
      '+554388092447',
    ])
  })

  it('também procura sem o nono dígito quando o número já vem com ele', () => {
    expect(callPhoneVariants('+55 (43) 98809-2447')).toEqual([
      '+5543988092447',
      '+554388092447',
    ])
  })

  it('não inventa variação para fixo nem para número de fora do Brasil', () => {
    expect(callPhoneVariants('554333334444')).toEqual(['+554333334444'])
    expect(callPhoneVariants('+493012345678')).toEqual(['+493012345678'])
  })
})
