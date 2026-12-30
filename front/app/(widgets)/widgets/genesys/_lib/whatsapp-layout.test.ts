import { describe, expect, it } from 'vitest'
import {
  blockingProblem,
  buildWhatsappLayout,
  previewBlock,
  variableIdOf,
  type WhatsappFormState,
} from './whatsapp-layout'

const template = {
  id: 'tpl-1',
  name: 'Boas-vindas',
  metaName: 'boas_vindas',
  language: 'pt_BR',
  body: 'Olá {{1}}, aqui é {{2}}.',
  variables: [
    { id: '1', description: 'Nome do cliente' },
    { id: '2', description: null },
  ],
  buttons: [],
}

function state(overrides: Partial<WhatsappFormState> = {}): WhatsappFormState {
  return {
    phones: [
      { value: '+5543988092447', type: 'WORK' },
      { value: '+5511972342616', type: 'MOBILE', owner: 'Ana' },
    ],
    phone: '+5543988092447',
    templates: [template],
    templateId: '',
    values: {},
    showErrors: false,
    sending: false,
    error: null,
    ...overrides,
  }
}

describe('buildWhatsappLayout', () => {
  it('só telefone e template; prévia escondida sem template', () => {
    const layout = buildWhatsappLayout(state())

    expect(Object.keys(layout.blocks)).toEqual(['phone', 'template', 'preview'])
    expect(layout.blocks.phone?.properties.values).toEqual({
      '+5543988092447': '(43) 98809-2447 · Trabalho',
      '+5511972342616': '(11) 97234-2616 · Celular · Ana',
    })
    expect(layout.blocks.template?.properties.values).toEqual({
      '': 'Escolha um template',
      'tpl-1': 'Boas-vindas',
    })
    expect(layout.blocks.preview?.visible).toBe(false)
  })

  it('com template, mostra um campo por variável e a prévia preenchida', () => {
    const layout = buildWhatsappLayout(
      state({ templateId: 'tpl-1', values: { '1': 'João', '2': 'Maria' } }),
    )

    expect(Object.keys(layout.blocks)).toEqual([
      'phone',
      'template',
      'var_1',
      'var_2',
      'preview',
    ])
    expect(layout.blocks.var_1?.properties).toMatchObject({
      title: 'Nome do cliente',
      value: 'João',
      errorText: '',
    })
    expect(layout.blocks.var_2?.properties.title).toBe('Variável {{2}}')
    expect(layout.blocks.preview?.properties.block).toMatchObject({
      properties: { value: 'Olá João, aqui é Maria.' },
    })
  })

  it('enviando, trava os selects e o botão carrega', () => {
    const layout = buildWhatsappLayout(
      state({ templateId: 'tpl-1', sending: true }),
    )

    expect(layout.primaryButton.state).toBe('loading')
    expect(layout.blocks.phone?.properties.disabled).toBe(true)
    expect(layout.blocks.template?.properties.disabled).toBe(true)
    expect(layout.blocks.var_1?.properties.disabled).toBe(true)
  })

  it('variável vazia ganha erro no campo depois de tentar enviar', () => {
    const layout = buildWhatsappLayout(
      state({ templateId: 'tpl-1', values: { '1': 'João' }, showErrors: true }),
    )
    expect(layout.blocks.var_1?.properties.errorText).toBe('')
    expect(layout.blocks.var_2?.properties.errorText).toBe('Obrigatório')
  })

  it('avisos só aparecem depois de tentar enviar', () => {
    expect(buildWhatsappLayout(state()).blocks.error).toBeUndefined()
    expect(
      buildWhatsappLayout(state({ showErrors: true })).blocks.error,
    ).toBeDefined()
  })

  it('erro do servidor aparece no topo', () => {
    const layout = buildWhatsappLayout(state({ error: 'Falhou' }))
    expect(Object.keys(layout.blocks)[0]).toBe('error')
  })
})

describe('blockingProblem', () => {
  it('libera quando o card preencheu tudo', () => {
    expect(
      blockingProblem(
        state({ templateId: 'tpl-1', values: { '1': 'João', '2': 'Maria' } }),
      ),
    ).toBeNull()
  })

  it('sem template, pede para escolher', () => {
    expect(blockingProblem(state())).toBe('Escolha um template.')
  })

  it('sem telefone no card, avisa', () => {
    expect(blockingProblem(state({ phones: [], phone: '' }))).toBe(
      'Nenhum telefone neste card.',
    )
  })

  it('variável vazia pede preenchimento', () => {
    expect(
      blockingProblem(state({ templateId: 'tpl-1', values: { '1': 'João' } })),
    ).toBe('Preencha as variáveis do template.')
  })
})

describe('previewBlock', () => {
  it('reflete o valor digitado', () => {
    const block = previewBlock(
      state({ templateId: 'tpl-1', values: { '1': 'Aline', '2': 'Gustavo' } }),
    )
    expect(block.visible).toBe(true)
    expect(block.properties.block).toMatchObject({
      properties: { value: 'Olá Aline, aqui é Gustavo.' },
    })
  })
})

describe('variableIdOf', () => {
  it('só reconhece blocos de variável', () => {
    expect(variableIdOf('var_1')).toBe('1')
    expect(variableIdOf('template')).toBeNull()
  })
})
