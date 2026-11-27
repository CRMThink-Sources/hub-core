import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export const PLATFORM_SIGNATURE_HEADER = 'x-platform-signature'

const TOLERANCE_SECONDS = 300

export type PlatformSignatureResult =
  | { ok: true }
  | { ok: false; reason: 'malformed' | 'expired' | 'mismatch' }

// Hash antes de comparar: timingSafeEqual exige o mesmo tamanho.
function sameDigest(a: string, b: string): boolean {
  const x = createHash('sha256').update(a).digest()
  const y = createHash('sha256').update(b).digest()
  return timingSafeEqual(x, y)
}

/**
 * Confere `X-Platform-Signature: t=<unix>,v1=<hex>` do instalador e dos eventos,
 * com `v1 = hmac-sha256(secret, t + "." + corpo cru)`. Usa o corpo exatamente
 * como chegou: JSON re-serializado muda os bytes e nunca bate. Na rotação do
 * segredo o header traz um `v1` por segredo, e basta um conferir.
 */
export function verifyPlatformSignature(input: {
  header: string | undefined
  rawBody: string | Buffer
  secrets: string[]
  now?: Date
}): PlatformSignatureResult {
  if (!input.header) return { ok: false, reason: 'malformed' }

  const parts = input.header.split(',').map(part => part.trim())
  const timestamp = Number(parts.find(p => p.startsWith('t='))?.slice(2))
  const signatures = parts.filter(p => p.startsWith('v1=')).map(p => p.slice(3))
  if (!Number.isInteger(timestamp) || signatures.length === 0) {
    return { ok: false, reason: 'malformed' }
  }

  const nowSeconds = (input.now ?? new Date()).getTime() / 1000
  if (Math.abs(nowSeconds - timestamp) > TOLERANCE_SECONDS) {
    return { ok: false, reason: 'expired' }
  }

  const body =
    typeof input.rawBody === 'string'
      ? input.rawBody
      : input.rawBody.toString('utf8')
  for (const secret of input.secrets) {
    const expected = createHmac('sha256', secret)
      .update(`${timestamp}.${body}`)
      .digest('hex')
    if (signatures.some(signature => sameDigest(signature, expected))) {
      return { ok: true }
    }
  }
  return { ok: false, reason: 'mismatch' }
}
