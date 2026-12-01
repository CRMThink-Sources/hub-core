import { describe, expect, it } from 'vitest'
import {
  PREMIUM_VERIFY_KEYS,
  premiumAllowed,
  usesPremiumVerify,
  withoutPremiumVerify,
} from './premium-features'

describe('usesPremiumVerify', () => {
  it.each(PREMIUM_VERIFY_KEYS)('%s ligado usa Premium', key => {
    expect(usesPremiumVerify({ [key]: true })).toBe(true)
  })

  it('tudo desligado não usa Premium', () => {
    expect(
      usesPremiumVerify({
        selfie_enabled: false,
        facial_biometrics_enabled: false,
        handwritten_enabled: false,
        official_document_enabled: false,
        rubrica: false,
      }),
    ).toBe(false)
  })

  it.each([null, undefined, {}])('%j não usa Premium', verify => {
    expect(usesPremiumVerify(verify)).toBe(false)
  })
})

describe('withoutPremiumVerify', () => {
  it('desliga todos os recursos Premium', () => {
    const result = withoutPremiumVerify({
      selfie_enabled: true,
      rubrica: true,
      handwritten_enabled: false,
    })

    expect(usesPremiumVerify(result)).toBe(false)
    for (const key of PREMIUM_VERIFY_KEYS) expect(result[key]).toBe(false)
  })

  it('aceita configuração vazia', () => {
    expect(usesPremiumVerify(withoutPremiumVerify(null))).toBe(false)
  })
})

describe('premiumAllowed', () => {
  it('assinante libera', () => {
    expect(premiumAllowed(true)).toBe(true)
  })

  it('não assinante bloqueia', () => {
    expect(premiumAllowed(false)).toBe(false)
  })

  it('sem como saber (null) libera', () => {
    expect(premiumAllowed(null)).toBe(true)
  })
})
