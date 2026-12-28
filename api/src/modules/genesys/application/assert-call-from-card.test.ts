import { AxiosError } from 'axios'
import { describe, expect, it } from 'vitest'
import { BitrixApiError } from '@/shared/infra/clients/bitrix-api.error'
import { assertCallFromCard } from './assert-call-from-card'
import type { CallActivityInput } from './register-call-activity'
import type { GenesysConversation } from '../infra/clients/genesys.client'

const call: CallActivityInput = {
  ownerTypeId: 2,
  ownerId: 77,
  conversationId: '6f1c2a5e-8f0a-4c4e-9a43-2f0f1d6f8b11',
  direction: 'Inbound',
  phone: '+5547991234567',
  remoteName: null,
  connectedTime: null,
  durationSeconds: 0,
}

/** Negócio 77 → contato 5 com o telefone do cliente. */
function userBitrix(contactPhone = '(47) 99123-4567') {
  return {
    callMethod: (method: string) => {
      if (method === 'crm.deal.get') {
        return Promise.resolve({ CONTACT_ID: '5', COMPANY_ID: null })
      }
      return Promise.resolve({ PHONE: [{ VALUE: contactPhone }] })
    },
  }
}

function genesysWith(participants: GenesysConversation['participants']) {
  return {
    getConversation: () =>
      Promise.resolve({ id: call.conversationId, participants }),
  }
}

describe('assertCallFromCard', () => {
  it('aceita quando o cliente da conversa no Genesys é telefone do card', async () => {
    await expect(
      assertCallFromCard(
        {
          userBitrix: userBitrix(),
          genesys: genesysWith([
            { purpose: 'agent', address: 'tel:+554720184494' },
            { purpose: 'customer', ani: 'tel:+5547991234567' },
          ]),
        },
        call,
        [call.phone],
      ),
    ).resolves.toBeUndefined()
  })

  // Com credencial, o número enviado pela aba não vale: vem do Genesys.
  it('ignora o número enviado pela aba quando o Genesys diz outro', async () => {
    await expect(
      assertCallFromCard(
        {
          userBitrix: userBitrix(),
          genesys: genesysWith([
            { purpose: 'customer', address: 'tel:+5511988887777' },
          ]),
        },
        call,
        [call.phone],
      ),
    ).rejects.toMatchObject({ errorCode: 'genesys.call.number_mismatch' })
  })

  it('não confunde o número da empresa com o do cliente', async () => {
    await expect(
      assertCallFromCard(
        {
          userBitrix: userBitrix('47 2018-4494'),
          genesys: genesysWith([
            { purpose: 'agent', address: 'tel:+554720184494' },
            { purpose: 'customer', address: 'tel:+5511988887777' },
          ]),
        },
        call,
        [call.phone],
      ),
    ).rejects.toMatchObject({ errorCode: 'genesys.call.number_mismatch' })
  })

  it('recusa conversa que o Genesys não conhece', async () => {
    await expect(
      assertCallFromCard(
        {
          userBitrix: userBitrix(),
          genesys: { getConversation: () => Promise.resolve(null) },
        },
        call,
        [call.phone],
      ),
    ).rejects.toMatchObject({ errorCode: 'genesys.call.number_mismatch' })
  })

  it('no modo só PEF confere o número enviado pela aba', async () => {
    await expect(
      assertCallFromCard({ userBitrix: userBitrix(), genesys: null }, call, [
        call.phone,
      ]),
    ).resolves.toBeUndefined()
  })

  it('recusa quando o usuário não vê o card', async () => {
    const denied = {
      callMethod: () =>
        Promise.reject(
          new BitrixApiError('crm.deal.get', 'ACCESS_DENIED', undefined, 'x'),
        ),
    }

    await expect(
      assertCallFromCard({ userBitrix: denied, genesys: null }, call, [
        call.phone,
      ]),
    ).rejects.toMatchObject({ errorCode: 'genesys.card.not_visible' })
  })

  it('Genesys fora do ar: confere pelos números da aba', async () => {
    const down = {
      getConversation: () => Promise.reject(new Error('503')),
    }

    await expect(
      assertCallFromCard({ userBitrix: userBitrix(), genesys: down }, call, [
        '+5511900000000',
        call.phone,
      ]),
    ).resolves.toBeUndefined()
    await expect(
      assertCallFromCard({ userBitrix: userBitrix(), genesys: down }, call, [
        '+5511900000000',
      ]),
    ).rejects.toMatchObject({ errorCode: 'genesys.call.number_mismatch' })
  })

  it('no modo só PEF aceita o segundo número da aba', async () => {
    await expect(
      assertCallFromCard({ userBitrix: userBitrix(), genesys: null }, call, [
        '+5511900000000',
        '(47) 99123-4567',
      ]),
    ).resolves.toBeUndefined()
  })

  // Limite do Bitrix não é falta de permissão: o agente tem que tentar de novo.
  it('Bitrix ocupado vira indisponível, não sem acesso', async () => {
    const busy = {
      callMethod: () =>
        Promise.reject(
          new BitrixApiError(
            'crm.deal.get',
            'QUERY_LIMIT_EXCEEDED',
            undefined,
            'x',
          ),
        ),
    }
    const offline = {
      callMethod: () => Promise.reject(new Error('ECONNRESET')),
    }

    for (const userBitrix of [busy, offline]) {
      await expect(
        assertCallFromCard({ userBitrix, genesys: null }, call, [call.phone]),
      ).rejects.toMatchObject({ errorCode: 'genesys.bitrix.unavailable' })
    }
  })

  // O CRM recusa com `error: ""`: chega como 4xx do axios, não BitrixApiError.
  it('recusa do CRM sem código continua sendo sem acesso', async () => {
    const denied = new AxiosError('400', 'ERR_BAD_REQUEST')
    denied.response = { status: 400 } as never

    await expect(
      assertCallFromCard(
        {
          userBitrix: { callMethod: () => Promise.reject(denied) },
          genesys: null,
        },
        call,
        [call.phone],
      ),
    ).rejects.toMatchObject({ errorCode: 'genesys.card.not_visible' })
  })

  it('negócio: contato com Bitrix instável não vira número errado', async () => {
    const flaky = {
      callMethod: (method: string) =>
        method === 'crm.deal.get'
          ? Promise.resolve({ CONTACT_ID: '5', COMPANY_ID: null })
          : Promise.reject(new Error('ECONNRESET')),
    }

    await expect(
      assertCallFromCard({ userBitrix: flaky, genesys: null }, call, [
        call.phone,
      ]),
    ).rejects.toMatchObject({ errorCode: 'genesys.bitrix.unavailable' })
  })
})
