import { describe, expect, it } from 'vitest'
import type { ConnectorTemplate } from '@/app/hooks/use-connector-templates'
import {
  canEditTemplate,
  categoryLocked,
  EMPTY_FILTERS,
  filterTemplates,
  firstMissingKey,
  insertNextVariable,
  insertNamedVariable,
  extractBodyVariables,
  mixedVariableOf,
  variableNameProblem,
  buildBodyExample,
  formInitialOf,
  hasActiveFilters,
  previewSegments,
} from './template-view'

const template = (
  overrides: Partial<ConnectorTemplate> = {},
): ConnectorTemplate => ({
  id: 'tpl_1',
  name: 'promo_natal',
  category: 'MARKETING',
  language: 'pt_BR',
  status: 'APPROVED',
  components: [{ type: 'BODY', text: 'Promoção de Natal para {{1}}' }],
  ...overrides,
})

const list = [
  template(),
  template({ id: 'tpl_2', name: 'promo_pascoa', status: 'REJECTED' }),
  template({
    id: 'tpl_3',
    name: 'boleto_vencido',
    category: 'UTILITY',
    status: 'PENDING',
    components: [
      { type: 'HEADER', format: 'IMAGE' },
      { type: 'BODY', text: 'Seu boleto venceu' },
    ],
  }),
]

describe('filterTemplates', () => {
  it('busca por nome', () => {
    expect(
      filterTemplates(list, { ...EMPTY_FILTERS, query: 'promo' }).map(
        t => t.name,
      ),
    ).toEqual(['promo_natal', 'promo_pascoa'])
  })

  it('busca pelo corpo, sem diferenciar acento nem maiúscula', () => {
    expect(
      filterTemplates(list, { ...EMPTY_FILTERS, query: 'PROMOCAO' }).map(
        t => t.name,
      ),
    ).toEqual(['promo_natal', 'promo_pascoa'])
  })

  it('combina status, categoria e "com imagem"', () => {
    expect(
      filterTemplates(list, { ...EMPTY_FILTERS, status: 'REJECTED' }).map(
        t => t.name,
      ),
    ).toEqual(['promo_pascoa'])
    expect(
      filterTemplates(list, {
        ...EMPTY_FILTERS,
        category: 'UTILITY',
        onlyImage: true,
      }).map(t => t.name),
    ).toEqual(['boleto_vencido'])
  })

  it('nada encontrado devolve lista vazia', () => {
    expect(
      filterTemplates(list, { ...EMPTY_FILTERS, query: 'inexistente' }),
    ).toEqual([])
  })

  it('sabe quando há filtro ativo', () => {
    expect(hasActiveFilters(EMPTY_FILTERS)).toBe(false)
    expect(hasActiveFilters({ ...EMPTY_FILTERS, onlyImage: true })).toBe(true)
  })
})

describe('edição', () => {
  it('só aprovado e rejeitado são editáveis', () => {
    expect(canEditTemplate('APPROVED')).toBe(true)
    expect(canEditTemplate('REJECTED')).toBe(true)
    expect(canEditTemplate('PENDING')).toBe(false)
  })

  it('categoria trava só em aprovado', () => {
    expect(categoryLocked('APPROVED')).toBe(true)
    expect(categoryLocked('REJECTED')).toBe(false)
  })

  it('monta o estado inicial a partir dos componentes da Meta', () => {
    const initial = formInitialOf(
      template({
        components: [
          {
            type: 'HEADER',
            format: 'IMAGE',
            example: { header_handle: ['https://scontent.whatsapp.net/x'] },
          },
          {
            type: 'BODY',
            text: 'Olá {{1}}, pedido {{2}}',
            example: { body_text: [['Ana', 'PED-1']] },
          },
          { type: 'FOOTER', text: 'Loja' },
          {
            type: 'BUTTONS',
            buttons: [
              {
                type: 'URL',
                text: 'Rastrear',
                url: 'https://loja.com/{{1}}',
                example: ['https://loja.com/1'],
              },
              { type: 'COPY_CODE', example: ['CUPOM'] } as never,
            ],
          },
        ],
      }),
    )

    expect(initial).toMatchObject({
      name: 'promo_natal',
      header: 'IMAGE',
      body: 'Olá {{1}}, pedido {{2}}',
      footer: 'Loja',
      examples: { 1: 'Ana', 2: 'PED-1' },
    })
    expect(initial.buttons).toEqual([
      {
        type: 'URL',
        text: 'Rastrear',
        url: 'https://loja.com/{{1}}',
        example: ['https://loja.com/1'],
      },
      { type: 'COPY_CODE', example: 'CUPOM' },
    ])
  })
})

describe('previewSegments', () => {
  it('destaca as variáveis', () => {
    expect(previewSegments('Olá {{1}}, sua oferta chegou')).toEqual([
      { text: 'Olá ', variable: false },
      { text: '{{1}}', variable: true },
      { text: ', sua oferta chegou', variable: false },
    ])
  })
})

describe('insertNextVariable', () => {
  it('insere {{1}} num texto sem variáveis, no cursor', () => {
    expect(insertNextVariable('Olá !', 4)).toEqual({
      text: 'Olá {{1}}!',
      cursor: 9,
    })
  })

  it('usa o maior número já usado mais um', () => {
    expect(insertNextVariable('{{2}} e {{1}}', 13).text).toBe(
      '{{2}} e {{1}}{{3}}',
    )
  })
})

describe('firstMissingKey', () => {
  const ok = {
    nameValid: true,
    body: 'Oi',
    examplesFilled: true,
    headerViolation: null,
  }

  it('aponta o primeiro campo que falta, na ordem do formulário', () => {
    expect(firstMissingKey({ ...ok, nameValid: false, body: '' })).toBe(
      'form.pendente.nome',
    )
    expect(firstMissingKey({ ...ok, body: ' ' })).toBe('form.pendente.corpo')
    expect(firstMissingKey({ ...ok, headerViolation: 'file_required' })).toBe(
      'form.cabecalho.erros.file_required',
    )
    expect(firstMissingKey(ok)).toBeNull()
  })
})

describe('variáveis nomeadas', () => {
  describe('extractBodyVariables', () => {
    it('posicional: números em ordem crescente, sem repetir', () => {
      expect(
        extractBodyVariables('{{2}} e {{1}} e {{2}}', 'POSITIONAL'),
      ).toEqual(['1', '2'])
    })

    it('nomeado: nomes na ordem de aparição, sem repetir', () => {
      expect(
        extractBodyVariables('{{b}} {{a}} {{b}} {{ c }}', 'NAMED'),
      ).toEqual(['b', 'a', 'c'])
    })

    it('ignora a variável do outro formato', () => {
      expect(extractBodyVariables('{{1}} {{nome}}', 'POSITIONAL')).toEqual([
        '1',
      ])
      expect(extractBodyVariables('{{1}} {{nome}}', 'NAMED')).toEqual(['nome'])
    })
  })

  describe('mixedVariableOf', () => {
    it('acusa nome em template numerado e número em template nomeado', () => {
      expect(mixedVariableOf('Olá {{nome}}', 'POSITIONAL')).toBe('nome')
      expect(mixedVariableOf('Olá {{1}}', 'NAMED')).toBe('1')
    })

    it('devolve null sem mistura', () => {
      expect(mixedVariableOf('Olá {{1}}', 'POSITIONAL')).toBeNull()
      expect(mixedVariableOf('Olá {{nome}}', 'NAMED')).toBeNull()
      expect(mixedVariableOf('Sem variável', 'NAMED')).toBeNull()
    })
  })

  describe('variableNameProblem', () => {
    it.each([
      ['nome_cliente', null],
      ['pedido2', null],
      ['', 'empty'],
      ['   ', 'empty'],
      ['Nome', 'invalid'],
      ['nome cliente', 'invalid'],
      ['nomé', 'invalid'],
      ['123', 'invalid'],
    ])('"%s" → %s', (name, expected) => {
      expect(variableNameProblem(name, 'Olá')).toBe(expected)
    })

    it('acusa nome que já está no corpo', () => {
      expect(variableNameProblem('nome', 'Olá {{nome}}')).toBe('duplicate')
    })
  })

  describe('insertNamedVariable', () => {
    it('insere {{nome}} no cursor e deixa o cursor depois dela', () => {
      expect(insertNamedVariable('Olá !', 4, 'nome')).toEqual({
        text: 'Olá {{nome}}!',
        cursor: 12,
        duplicate: false,
      })
    })

    it('não duplica: leva o cursor para a variável que já existe', () => {
      expect(insertNamedVariable('Olá {{nome}}, oi', 0, 'nome')).toEqual({
        text: 'Olá {{nome}}, oi',
        cursor: 12,
        duplicate: true,
      })
    })
  })

  describe('buildBodyExample', () => {
    it('posicional: lista de valores em ordem', () => {
      expect(
        buildBodyExample(
          ['1', '2'],
          { '1': ' Maria ', '2': 'A-1' },
          'POSITIONAL',
        ),
      ).toEqual({ body_text: [['Maria', 'A-1']] })
    })

    it('nomeado: pares nome/valor', () => {
      expect(
        buildBodyExample(['nome_cliente'], { nome_cliente: 'Maria' }, 'NAMED'),
      ).toEqual({
        body_text_named_params: [
          { param_name: 'nome_cliente', example: 'Maria' },
        ],
      })
    })

    it('sem variável não manda exemplo', () => {
      expect(buildBodyExample([], {}, 'NAMED')).toBeUndefined()
    })
  })

  describe('formInitialOf', () => {
    it('lê formato e exemplos de um template nomeado', () => {
      const initial = formInitialOf(
        template({
          parameterFormat: 'NAMED',
          components: [
            {
              type: 'BODY',
              text: 'Olá {{nome_cliente}}',
              example: {
                body_text_named_params: [
                  { param_name: 'nome_cliente', example: 'Maria' },
                ],
              },
            },
          ],
        }),
      )

      expect(initial.parameterFormat).toBe('NAMED')
      expect(initial.examples).toEqual({ nome_cliente: 'Maria' })
    })

    it('template sem formato é posicional', () => {
      expect(formInitialOf(template()).parameterFormat).toBe('POSITIONAL')
    })
  })

  it('previewSegments destaca variável nomeada', () => {
    expect(previewSegments('Olá {{nome_cliente}}!')).toEqual([
      { text: 'Olá ', variable: false },
      { text: '{{nome_cliente}}', variable: true },
      { text: '!', variable: false },
    ])
  })

  it('firstMissingKey acusa variáveis misturadas depois do corpo', () => {
    expect(
      firstMissingKey({
        nameValid: true,
        body: 'Olá {{nome}}',
        examplesFilled: true,
        headerViolation: null,
        mixedVariable: 'nome',
      }),
    ).toBe('form.pendente.mistura')
  })
})
