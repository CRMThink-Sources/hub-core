import { describe, expect, it } from 'vitest'
import { describePayloadShape } from './describe-payload-shape'

describe('describePayloadShape', () => {
  it('devolve só tipos, nunca valores', () => {
    const shape = describePayloadShape({
      phone: '5511999990000',
      text: 'Olá, João',
      count: 3,
      flag: true,
      nothing: null,
    })

    expect(shape).toEqual({
      phone: 'string',
      text: 'string',
      count: 'number',
      flag: 'boolean',
      nothing: 'null',
    })
    expect(JSON.stringify(shape)).not.toContain('5511999990000')
    expect(JSON.stringify(shape)).not.toContain('João')
  })

  it('descreve objeto aninhado e lista pelo primeiro item e pelo tamanho', () => {
    expect(
      describePayloadShape({ bindings: [{ id: 1, kind: 'x' }, { id: 2 }] }),
    ).toEqual({ bindings: [{ id: 'number', kind: 'string' }, 'x2'] })
    expect(describePayloadShape({ empty: [] })).toEqual({ empty: 'array(0)' })
  })

  it('limita profundidade, quantidade e tamanho das chaves', () => {
    const deep = { a: { b: { c: { d: 'secret' } } } }
    expect(describePayloadShape(deep)).toEqual({
      a: { b: { c: 'object' } },
    })

    const many = Object.fromEntries(
      Array.from({ length: 50 }, (_, i) => [`k${i}`, 1]),
    )
    expect(Object.keys(describePayloadShape(many) as object)).toHaveLength(30)

    const longKey = describePayloadShape({ ['x'.repeat(100)]: 1 }) as Record<
      string,
      string
    >
    expect(Object.keys(longKey)[0]).toHaveLength(40)
  })

  it('aceita valor ausente e primitivo', () => {
    expect(describePayloadShape(undefined)).toBe('undefined')
    expect(describePayloadShape('texto')).toBe('string')
  })
})
