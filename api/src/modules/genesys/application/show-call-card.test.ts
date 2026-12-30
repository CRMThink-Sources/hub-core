import { describe, expect, it, vi } from 'vitest'
import {
  showCallCard,
  type CallCardDeps,
  type CrmPhoneClick,
} from './show-call-card'

function makeDeps(overrides: Partial<CallCardDeps> = {}) {
  return {
    findInstallation: vi.fn<CallCardDeps['findInstallation']>(() =>
      Promise.resolve({ domain: 'acme.bitrix24.com.br', appId: 'app-1' }),
    ),
    currentUserId: vi.fn<CallCardDeps['currentUserId']>(() =>
      Promise.resolve('7'),
    ),
    showCallCard: vi.fn<CallCardDeps['showCallCard']>(() => Promise.resolve()),
    ...overrides,
  }
}

const click: CrmPhoneClick = {
  domain: 'ACME.bitrix24.com.br',
  accessToken: 'token-do-evento',
  userId: '7',
  lineNumber: 'GENESYS',
  callId: 'externalCall.abc',
}

describe('showCallCard', () => {
  it('abre o card de chamada para quem clicou, no portal da instalação', async () => {
    const deps = makeDeps()

    await expect(showCallCard(deps, click)).resolves.toEqual({ handled: true })

    expect(deps.currentUserId).toHaveBeenCalledWith(
      'acme.bitrix24.com.br',
      'token-do-evento',
    )
    expect(deps.showCallCard).toHaveBeenCalledWith(
      'acme.bitrix24.com.br',
      'token-do-evento',
      'externalCall.abc',
      '7',
    )
  })

  it('ignora clique de outra linha de saída', async () => {
    const deps = makeDeps()

    await expect(
      showCallCard(deps, { ...click, lineNumber: 'THINKZAP-1' }),
    ).resolves.toEqual({ handled: false, reason: 'other_line' })
    expect(deps.findInstallation).not.toHaveBeenCalled()
  })

  it('não abre sem instalação ativa', async () => {
    const deps = makeDeps({
      findInstallation: vi.fn(() => Promise.resolve(null)),
    })

    await expect(showCallCard(deps, click)).resolves.toEqual({
      handled: false,
      reason: 'not_installed',
    })
    expect(deps.showCallCard).not.toHaveBeenCalled()
  })

  it('não abre quando o token é de outro usuário', async () => {
    const deps = makeDeps({ currentUserId: vi.fn(() => Promise.resolve('8')) })

    await expect(showCallCard(deps, click)).resolves.toEqual({
      handled: false,
      reason: 'identity_unconfirmed',
    })
    expect(deps.showCallCard).not.toHaveBeenCalled()
  })

  it('não abre quando o Bitrix não confirma o token', async () => {
    const deps = makeDeps({ currentUserId: vi.fn(() => Promise.resolve(null)) })

    await expect(showCallCard(deps, click)).resolves.toMatchObject({
      handled: false,
    })
    expect(deps.showCallCard).not.toHaveBeenCalled()
  })
})
