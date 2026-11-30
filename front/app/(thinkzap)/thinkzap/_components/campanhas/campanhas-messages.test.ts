import { describe, expect, it } from 'vitest'
import pt from '@/messages/pt/thinkzap/campanhas.json'
import en from '@/messages/en/thinkzap/campanhas.json'
import es from '@/messages/es/thinkzap/campanhas.json'
import ptAside from '@/messages/pt/thinkzap/aside.json'
import enAside from '@/messages/en/thinkzap/aside.json'
import esAside from '@/messages/es/thinkzap/aside.json'
import { CAMPAIGN_SEGMENTS, SEGMENT_TONE } from '../../_lib/campaign-progress'

const leafKeys = (node: unknown, prefix = ''): string[] =>
  node && typeof node === 'object'
    ? Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
        leafKeys(value, prefix ? `${prefix}.${key}` : key),
      )
    : [prefix]

const valueAt = (messages: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (node, key) =>
        node && typeof node === 'object'
          ? (node as Record<string, unknown>)[key]
          : undefined,
      messages,
    )

/** Variáveis `{{x}}` de um texto, para conferir que a tradução não perdeu nenhuma. */
const placeholders = (text: unknown): string[] =>
  [...String(text).matchAll(/{{\s*(\w+)\s*}}/g)].map(match => match[1]).sort()

/**
 * Mesmo padrão de `envios-messages.test.ts`: chave que falta num idioma aparece crua
 * (o nome da chave) na tela de quem usa aquele idioma.
 */
describe('mensagens da aba Campanhas', () => {
  it('pt, en e es têm as mesmas chaves', () => {
    const keys = leafKeys(pt).sort()
    expect(leafKeys(en).sort()).toEqual(keys)
    expect(leafKeys(es).sort()).toEqual(keys)
  })

  it('nenhum texto vazio', () => {
    for (const messages of [pt, en, es]) {
      for (const key of leafKeys(messages)) {
        expect(valueAt(messages, key), key).toEqual(expect.any(String))
        expect(String(valueAt(messages, key)).trim(), key).not.toBe('')
      }
    }
  })

  it('as três línguas usam as mesmas variáveis em cada texto', () => {
    for (const key of leafKeys(pt)) {
      const expected = placeholders(valueAt(pt, key))
      expect(placeholders(valueAt(en, key)), `en ${key}`).toEqual(expected)
      expect(placeholders(valueAt(es, key)), `es ${key}`).toEqual(expected)
    }
  })

  it('toda faixa da barra de andamento tem rótulo nos três idiomas', () => {
    for (const segment of CAMPAIGN_SEGMENTS) {
      const { labelKey } = SEGMENT_TONE[segment]
      for (const messages of [pt, en, es]) {
        expect(valueAt(messages, labelKey), labelKey).toEqual(
          expect.any(String),
        )
      }
    }
  })

  it('o item de menu tem rótulo nos três idiomas', () => {
    expect(ptAside.campanhas).toBe('Campanhas')
    expect(enAside.campanhas).toBe('Campaigns')
    expect(esAside.campanhas).toBe('Campañas')
  })

  it('os avisos de agrupamento e de retenção dizem o que o produto faz', () => {
    expect(pt.notices.grouping).toContain('{{minutes}}')
    expect(pt.notices.retention).toContain('{{retentionDays}}')
    expect(pt.notices.zapi).toContain('Z-API')
    expect(en.title).toBe('Campaigns')
    expect(es.title).toBe('Campañas')
  })
})
