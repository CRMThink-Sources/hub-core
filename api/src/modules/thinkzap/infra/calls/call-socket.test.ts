import { describe, expect, it, vi } from 'vitest'
import { authenticateCallSocket, callRoom } from './call-socket'

const handshake = { domain: 'portal.bitrix24.com.br', accessToken: 'AT' }

function makeSocket(auth: unknown) {
  return { handshake: { auth }, join: vi.fn(), data: {} }
}

describe('authenticateCallSocket', () => {
  it('põe o usuário confirmado na sala dele', async () => {
    const socket = makeSocket(handshake)
    const next = vi.fn()
    const authenticate = vi.fn().mockResolvedValue({
      appId: 'app-1',
      bitrixUserId: '7',
    })

    await authenticateCallSocket(authenticate)(socket, next)

    expect(socket.join).toHaveBeenCalledWith(callRoom('app-1', '7'))
    expect(next).toHaveBeenCalledWith()
  })

  it.each([
    ['sem credenciais', {}, vi.fn()],
    ['token recusado', handshake, vi.fn().mockRejectedValue(new Error('x'))],
  ])('recusa a conexão: %s', async (_, auth, authenticate) => {
    const socket = makeSocket(auth)
    const next = vi.fn()

    await authenticateCallSocket(authenticate)(socket, next)

    expect(socket.join).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledWith(expect.any(Error))
  })
})
