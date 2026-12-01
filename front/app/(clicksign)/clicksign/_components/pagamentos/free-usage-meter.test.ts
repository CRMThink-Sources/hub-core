import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocumentUsage } from '../data/use-settings'
import { FreeUsageMeter } from './free-usage-meter'

const state = vi.hoisted(() => ({ usage: null as DocumentUsage | null }))

vi.mock('../data/use-settings', () => ({
  useSettings: () => ({ usage: state.usage }),
}))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { date?: string }) =>
      values?.date ? `${key}:${values.date}` : key,
    i18n: { language: 'pt-BR' },
  }),
}))

const render = () => renderToStaticMarkup(createElement(FreeUsageMeter))

describe('FreeUsageMeter', () => {
  beforeEach(() => {
    state.usage = null
  })

  it('assinante (sem uso): não mostra nada', () => {
    expect(render()).toBe('')
  })

  it('mostra x/limite, a barra proporcional e quando zera', () => {
    state.usage = { used: 3, limit: 5, resetsAt: '2026-12-01T03:00:00.000Z' }
    const html = render()
    expect(html).toContain('3/5')
    expect(html).toContain('width:60%')
    expect(html).toContain('aria-valuenow="3"')
    expect(html).toContain('freeUsageMeterResets:01/12/2026')
    expect(html).toContain('bg-primary')
  })

  it('no limite: barra cheia e aviso de bloqueio', () => {
    state.usage = { used: 5, limit: 5, resetsAt: '2026-12-01T03:00:00.000Z' }
    const html = render()
    expect(html).toContain('5/5')
    expect(html).toContain('width:100%')
    expect(html).toContain('freeUsageMeterExhausted:01/12/2026')
    expect(html).toContain('bg-amber-500')
  })

  it('acima do limite não estoura a barra', () => {
    state.usage = { used: 7, limit: 5, resetsAt: '2026-12-01T03:00:00.000Z' }
    const html = render()
    expect(html).toContain('7/5')
    expect(html).toContain('width:100%')
    expect(html).toContain('aria-valuenow="5"')
  })

  it('limite 0: barra cheia sem dividir por zero', () => {
    state.usage = { used: 0, limit: 0, resetsAt: '2026-12-01T03:00:00.000Z' }
    expect(render()).toContain('width:100%')
  })
})
