import { describe, expect, it } from 'vitest'
import type { RecipientSummary } from '../send-notice'
import {
  renderSendActivityLayout,
  THINKZAP_ICON_CODE,
  THINKZAP_LOGO_CODE,
} from './send-activity'
import type { SendCommentInput } from './send-comment'

const recipient = (
  overrides: Partial<RecipientSummary> = {},
): RecipientSummary => ({
  destination: '5543988092447',
  state: 'SENT',
  hasUnconfirmed: false,
  failedPart: null,
  ...overrides,
})

const input = (
  overrides: Partial<SendCommentInput> = {},
): SendCommentInput => ({
  locale: 'pt',
  kind: 'message',
  automation: false,
  fromPhone: '15559794265',
  text: 'Olá, tudo bem?',
  recipients: [recipient()],
  describeFailure: () => 'motivo',
  ...overrides,
})

const KEY_PATTERN = /^[A-Za-z0-9_-]+$/

const textOf = (block: { properties: Record<string, unknown> }) =>
  String((block.properties.value as string | undefined) ?? '')

describe('renderSendActivityLayout', () => {
  it('usa o ícone e o logo do ThinkZap e o título do envio', () => {
    const layout = renderSendActivityLayout(input())

    expect(layout.icon.code).toBe(THINKZAP_ICON_CODE)
    expect(layout.body.logo.code).toBe(THINKZAP_LOGO_CODE)
    expect(layout.header.title).toBe('Mensagem enviada')
  })

  it('traz De, Para, Mensagem e Status', () => {
    const { blocks } = renderSendActivityLayout(input()).body

    expect(Object.keys(blocks)).toEqual([
      'from',
      'to',
      'messageTitle',
      'message',
      'status',
    ])
    expect(textOf(blocks.message!)).toBe('Olá, tudo bem?')
  })

  it('o texto da mensagem vai como veio, sem escape de BBCode', () => {
    const { blocks } = renderSendActivityLayout(
      input({ text: 'Veja [b]isto[/b] & aquilo' }),
    ).body

    expect(textOf(blocks.message!)).toBe('Veja [b]isto[/b] & aquilo')
  })

  it('template: linha Template e linha própria de Template ID', () => {
    const { blocks } = renderSendActivityLayout(
      input({
        kind: 'template',
        template: {
          name: 'boas_vindas',
          language: 'pt_BR',
          templateId: '123456789',
        },
      }),
    ).body

    expect(JSON.stringify(blocks.template)).toContain('boas_vindas (pt_BR)')
    expect(JSON.stringify(blocks.templateId)).toContain('123456789')
  })

  it('template sem ID na Meta não leva a linha de Template ID', () => {
    const { blocks } = renderSendActivityLayout(
      input({
        kind: 'template',
        template: { name: 'boas_vindas', language: 'pt_BR' },
      }),
    ).body

    expect(blocks.template).toBeDefined()
    expect(blocks.templateId).toBeUndefined()
  })

  it('sem número da linha, a linha De some em vez de ir em branco', () => {
    const { blocks } = renderSendActivityLayout(input({ fromPhone: '' })).body

    expect(blocks.from).toBeUndefined()
  })

  it('sem texto, não há bloco de mensagem', () => {
    const { blocks } = renderSendActivityLayout(input({ text: '  ' })).body

    expect(blocks.messageTitle).toBeUndefined()
    expect(blocks.message).toBeUndefined()
  })

  it('falha de um destinatário mostra o motivo no status', () => {
    const { blocks } = renderSendActivityLayout(
      input({
        recipients: [
          recipient({
            state: 'FAILED',
            failedPart: { status: 'FAILED' } as RecipientSummary['failedPart'],
          }),
        ],
        describeFailure: () => 'número sem WhatsApp',
      }),
    ).body

    expect(JSON.stringify(blocks.status)).toContain(
      'Falhou: número sem WhatsApp',
    )
  })

  it('arquivos enviados e não enviados viram campos', () => {
    const { blocks } = renderSendActivityLayout(
      input({
        files: {
          sent: ['a.pdf'],
          failed: [{ name: 'b.png', reason: 'too_large' }],
        },
      }),
    ).body

    expect(blocks.file0).toBeDefined()
    expect(blocks.file1).toBeDefined()
    expect(JSON.stringify(blocks.file1)).toContain('b.png')
  })

  it('vários destinatários: título de status e uma linha por destinatário', () => {
    const { blocks } = renderSendActivityLayout(
      input({
        recipients: [
          recipient({ destination: '5511111111111' }),
          recipient({ destination: '5522222222222', state: 'DELIVERED' }),
        ],
      }),
    ).body

    expect(textOf(blocks.statusTitle!)).toBe('Status:')
    expect(textOf(blocks.recipient0!)).toContain('5511111111111')
    expect(textOf(blocks.recipient1!)).toContain('5522222222222')
    // Com vários, o "Para" é a quantidade.
    expect(JSON.stringify(blocks.to)).toContain('"2"')
  })

  it('lista longa resume por estado e detalha só o que pede atenção', () => {
    const many = Array.from({ length: 25 }, (_, i) =>
      recipient({ destination: `55110000000${i}` }),
    )
    const { blocks } = renderSendActivityLayout(
      input({
        recipients: [
          ...many,
          recipient({ destination: '5599', state: 'FAILED' }),
        ],
      }),
    ).body

    expect(textOf(blocks.total0!)).toBe('Enviado: 25')
    expect(textOf(blocks.recipient0!)).toContain('5599')
    expect(blocks.recipient1).toBeUndefined()
  })

  it('corta a lista de falhas no teto e diz quantas ficaram de fora', () => {
    const failed = Array.from({ length: 45 }, (_, i) =>
      recipient({ destination: `55${i}`, state: 'FAILED' }),
    )
    const { blocks } = renderSendActivityLayout(
      input({
        recipients: [
          ...failed,
          ...Array.from({ length: 5 }, () => recipient()),
        ],
      }),
    ).body

    const lines = Object.keys(blocks).filter(key => key.startsWith('recipient'))
    expect(lines).toHaveLength(30)
    expect(textOf(blocks.omitted!)).toBe('+15')
  })

  it('toda chave de bloco usa só os caracteres que o Bitrix aceita', () => {
    const { blocks } = renderSendActivityLayout(
      input({
        kind: 'template',
        template: { name: 'a', language: 'pt_BR', templateId: '1' },
        files: { sent: ['a'], failed: [{ name: 'b', reason: 'unavailable' }] },
        recipients: [
          recipient(),
          recipient({ destination: '2', state: 'FAILED' }),
        ],
      }),
    ).body

    for (const key of Object.keys(blocks)) expect(key).toMatch(KEY_PATTERN)
  })

  it('nenhum bloco de texto vai com valor vazio', () => {
    const { blocks } = renderSendActivityLayout(input()).body

    for (const block of Object.values(blocks)) {
      if (block.type === 'text') expect(textOf(block)).not.toBe('')
    }
  })
})
