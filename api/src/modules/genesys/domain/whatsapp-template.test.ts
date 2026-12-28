import { describe, expect, it } from 'vitest'
import {
  classifyDeliveryFailure,
  deliveryFailureText,
  isTemplateNotApprovedError,
  isValidParameterValue,
  renderTemplateBody,
  toTemplateView,
  isSamePhone,
  toWhatsappAddress,
} from './whatsapp-template'

describe('toWhatsappAddress', () => {
  it.each([
    ['(48) 99999-0000', '5548999990000'],
    ['+55 48 99999-0000', '5548999990000'],
    ['048 3333-4444', '554833334444'],
    ['5547920184494', '5547920184494'],
    ['tel:+5547991234567', '5547991234567'],
    ['+1 415 555 0100', '14155550100'],
    ['00 351 912 345 678', '351912345678'],
  ])('%s → %s', (raw, expected) => {
    expect(toWhatsappAddress(raw)).toBe(expected)
  })

  // Sem respeitar o `+`, +1 415... virava 5514155550100: outro número no Brasil.
  it('não põe 55 em número que já tem DDI', () => {
    expect(toWhatsappAddress('+1 415 555 0100')).not.toMatch(/^55/)
  })

  it('recusa número sem DDD', () => {
    expect(toWhatsappAddress('99999-0000')).toBeNull()
  })
})

describe('isValidParameterValue', () => {
  it('aceita texto de uma linha', () => {
    expect(isValidParameterValue('Empresa Exemplo Ltda')).toBe(true)
  })

  // Regra da Meta: a mensagem volta recusada depois, sem dizer qual variável.
  it.each(['', '   ', 'a\nb', 'a\tb', 'a     b'])('recusa %j', value => {
    expect(isValidParameterValue(value)).toBe(false)
  })
})

describe('renderTemplateBody', () => {
  it('troca as variáveis e mantém as que não vieram', () => {
    expect(
      renderTemplateBody('Olá, {{1}}! Sou {{2}}, da {{3}}.', {
        '1': 'Maria',
        '2': 'João',
      }),
    ).toBe('Olá, Maria! Sou João, da {{3}}.')
  })
})

describe('toTemplateView', () => {
  it('extrai nome da Meta, variáveis e botões', () => {
    expect(
      toTemplateView({
        id: 'eeaf',
        name: 'prospecção Comercial',
        responseType: 'MessagingTemplate',
        texts: [{ content: 'Olá, {{1}}' }],
        substitutions: [{ id: '1' }],
        messagingTemplate: {
          whatsApp: {
            name: 'prospeccao_comercial',
            language: 'pt_BR',
            buttons: [{ type: 'QuickReply', contentText: 'Sim' }],
          },
        },
      }),
    ).toEqual({
      id: 'eeaf',
      name: 'prospecção Comercial',
      metaName: 'prospeccao_comercial',
      language: 'pt_BR',
      body: 'Olá, {{1}}',
      variables: [{ id: '1', description: null }],
      buttons: ['Sim'],
    })
  })

  it('descarta resposta pronta sem template da Meta', () => {
    expect(toTemplateView({ id: 'x', name: 'texto solto' })).toBeNull()
  })
})

describe('isTemplateNotApprovedError', () => {
  it('reconhece a recusa da Meta', () => {
    expect(
      isTemplateNotApprovedError(
        'Message delivery failed with the following payload: [GeneralError - template name (prospeccao_comercial) does not exist in pt_BR]',
      ),
    ).toBe(true)
  })
})

const MARKETING_LIMITED =
  'Message delivery failed with the following payload: [GeneralError - In order to maintain a healthy ecosystem engagement, the message failed to be delivered.]'

describe('classifyDeliveryFailure', () => {
  // Observado em 14/12/2026 na org da Leonora: mesmo número, três envios seguidos.
  it('reconhece o limite de marketing da Meta', () => {
    expect(classifyDeliveryFailure(MARKETING_LIMITED)).toBe(
      'genesys.whatsapp.marketing_limited',
    )
  })

  it('reconhece template não aprovado', () => {
    expect(
      classifyDeliveryFailure(
        '[GeneralError - template name (x) does not exist in pt_BR]',
      ),
    ).toBe('genesys.whatsapp.template_not_approved')
  })

  it('cai no genérico para o resto', () => {
    expect(classifyDeliveryFailure('Recipient not on WhatsApp')).toBe(
      'genesys.whatsapp.delivery_failed',
    )
  })
})

describe('deliveryFailureText', () => {
  it('troca o motivo da Meta por orientação em português', () => {
    expect(deliveryFailureText(MARKETING_LIMITED)).toMatch(
      /limitou mensagens de marketing/,
    )
  })

  it('mantém motivo desconhecido como veio', () => {
    expect(deliveryFailureText('Recipient not on WhatsApp')).toBe(
      'Recipient not on WhatsApp',
    )
  })
})

describe('isSamePhone', () => {
  it('casa formatos diferentes do mesmo número', () => {
    expect(isSamePhone('(047) 99123-4567', 'tel:+5547991234567')).toBe(true)
  })

  it('não casa números diferentes nem inválidos', () => {
    expect(isSamePhone('(47) 99123-4567', '+5511988887777')).toBe(false)
    expect(isSamePhone('123', '123')).toBe(false)
  })
})
