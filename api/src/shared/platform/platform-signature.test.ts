import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { verifyPlatformSignature } from './platform-signature'

const body = '{"eventId":"e1","type":"subscription.activated"}'
const now = new Date('2026-11-26T12:00:00Z')
const t = Math.floor(now.getTime() / 1000)

function sign(secret: string, timestamp = t, raw = body) {
  return createHmac('sha256', secret)
    .update(`${timestamp}.${raw}`)
    .digest('hex')
}

describe('verifyPlatformSignature', () => {
  it('aceita assinatura válida sobre o corpo cru', () => {
    const header = `t=${t},v1=${sign('segredo')}`

    expect(
      verifyPlatformSignature({
        header,
        rawBody: body,
        secrets: ['segredo'],
        now,
      }),
    ).toEqual({ ok: true })
  })

  it('aceita Buffer como corpo', () => {
    const header = `t=${t},v1=${sign('segredo')}`

    expect(
      verifyPlatformSignature({
        header,
        rawBody: Buffer.from(body),
        secrets: ['segredo'],
        now,
      }),
    ).toEqual({ ok: true })
  })

  it('aceita quando qualquer v1 bate com qualquer segredo vigente (rotação)', () => {
    const header = `t=${t},v1=${sign('antigo')},v1=${sign('novo')}`

    expect(
      verifyPlatformSignature({
        header,
        rawBody: body,
        secrets: ['novo'],
        now,
      }),
    ).toEqual({ ok: true })
  })

  it('recusa corpo alterado', () => {
    const header = `t=${t},v1=${sign('segredo')}`

    expect(
      verifyPlatformSignature({
        header,
        rawBody: body.replace('e1', 'e2'),
        secrets: ['segredo'],
        now,
      }),
    ).toEqual({ ok: false, reason: 'mismatch' })
  })

  it('recusa segredo errado', () => {
    const header = `t=${t},v1=${sign('outro')}`

    expect(
      verifyPlatformSignature({
        header,
        rawBody: body,
        secrets: ['segredo'],
        now,
      }),
    ).toEqual({ ok: false, reason: 'mismatch' })
  })

  it('recusa sem segredo configurado', () => {
    const header = `t=${t},v1=${sign('segredo')}`

    expect(
      verifyPlatformSignature({ header, rawBody: body, secrets: [], now }),
    ).toEqual({ ok: false, reason: 'mismatch' })
  })

  it('recusa timestamp fora da tolerância de 300s', () => {
    const old = t - 301
    const header = `t=${old},v1=${sign('segredo', old)}`

    expect(
      verifyPlatformSignature({
        header,
        rawBody: body,
        secrets: ['segredo'],
        now,
      }),
    ).toEqual({ ok: false, reason: 'expired' })
  })

  it.each([undefined, '', 'v1=abc', 't=abc,v1=abc', `t=${t}`])(
    'recusa header malformado: %s',
    header => {
      expect(
        verifyPlatformSignature({
          header,
          rawBody: body,
          secrets: ['segredo'],
          now,
        }),
      ).toEqual({ ok: false, reason: 'malformed' })
    },
  )
})
