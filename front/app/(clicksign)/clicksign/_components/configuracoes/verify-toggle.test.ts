import { describe, expect, it } from 'vitest'
import type { VerifySettings } from '../types'
import { toggleVerify } from './verify-toggle'

const none: VerifySettings = {
  selfie_enabled: false,
  facial_biometrics_enabled: false,
  handwritten_enabled: false,
  official_document_enabled: false,
  rubrica: false,
  icp_brasil_enabled: false,
  registro_civil_enabled: false,
}

describe('toggleVerify', () => {
  it('certificado digital desliga registro civil, imagens e manuscrita', () => {
    const result = toggleVerify(
      {
        ...none,
        registro_civil_enabled: true,
        selfie_enabled: true,
        facial_biometrics_enabled: true,
        official_document_enabled: true,
        handwritten_enabled: true,
        rubrica: true,
      },
      'icp_brasil_enabled',
      true,
    )

    expect(result).toEqual({ ...none, icp_brasil_enabled: true, rubrica: true })
  })

  it('registro civil desliga o certificado digital', () => {
    const result = toggleVerify(
      { ...none, icp_brasil_enabled: true },
      'registro_civil_enabled',
      true,
    )

    expect(result.icp_brasil_enabled).toBe(false)
    expect(result.registro_civil_enabled).toBe(true)
  })

  it('imagem desliga certificado e registro civil', () => {
    const result = toggleVerify(
      { ...none, icp_brasil_enabled: true },
      'selfie_enabled',
      true,
    )

    expect(result.icp_brasil_enabled).toBe(false)
    expect(result.selfie_enabled).toBe(true)
  })

  it('manuscrita desliga o certificado', () => {
    const result = toggleVerify(
      { ...none, icp_brasil_enabled: true },
      'handwritten_enabled',
      true,
    )

    expect(result.icp_brasil_enabled).toBe(false)
    expect(result.handwritten_enabled).toBe(true)
  })

  it('rubrica convive com o certificado', () => {
    const result = toggleVerify(
      { ...none, icp_brasil_enabled: true },
      'rubrica',
      true,
    )

    expect(result.icp_brasil_enabled).toBe(true)
    expect(result.rubrica).toBe(true)
  })

  it('desmarcar não mexe nas outras', () => {
    const current = { ...none, selfie_enabled: true, rubrica: true }

    expect(toggleVerify(current, 'selfie_enabled', false)).toEqual({
      ...current,
      selfie_enabled: false,
    })
  })
})
