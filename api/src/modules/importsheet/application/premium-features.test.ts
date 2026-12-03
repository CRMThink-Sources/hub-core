import { describe, expect, it } from 'vitest'
import type { ImportConfigMapping } from '../domain/entities/import'
import { premiumImportFeatures, premiumRunFeatures } from './premium-features'

const mapping = (
  target: ImportConfigMapping['target'],
): ImportConfigMapping => ({
  columnIndex: 0,
  columnLabel: 'A',
  fieldName: 'TITLE',
  isIdentifier: false,
  target,
})

const target = (entityCode: 'LEAD' | 'DEAL' | 'SPA' | 'TASK' | 'FEED') => ({
  entityCode,
  entityTypeId: null,
  categoryId: null,
})

describe('premiumRunFeatures', () => {
  it('Lead/Negócio só com campos da entidade principal é grátis', () => {
    expect(
      premiumRunFeatures({
        target: target('LEAD'),
        mappings: [mapping('main')],
      }),
    ).toEqual([])
    expect(
      premiumRunFeatures({
        target: target('DEAL'),
        mappings: [mapping('main')],
      }),
    ).toEqual([])
  })

  it.each(['SPA', 'TASK', 'FEED'] as const)('%s é Premium', code => {
    expect(
      premiumRunFeatures({ target: target(code), mappings: [mapping('main')] }),
    ).toEqual(['entity'])
  })

  it.each(['contact', 'company'] as const)(
    'campo mapeado para %s vinculado é Premium',
    linked => {
      expect(
        premiumRunFeatures({
          target: target('DEAL'),
          mappings: [mapping('main'), mapping(linked)],
        }),
      ).toEqual(['linked'])
    },
  )
})

describe('premiumImportFeatures', () => {
  it('agendamento automático é Premium', () => {
    expect(
      premiumImportFeatures({
        scheduled: true,
        config: { target: target('LEAD'), mappings: [mapping('main')] },
      }),
    ).toEqual(['schedule'])
  })

  it('soma os recursos usados', () => {
    expect(
      premiumImportFeatures({
        scheduled: true,
        config: { target: target('SPA'), mappings: [mapping('contact')] },
      }),
    ).toEqual(['schedule', 'entity', 'linked'])
  })

  it('manual sem recurso Premium é grátis', () => {
    expect(
      premiumImportFeatures({
        scheduled: false,
        config: { target: target('LEAD'), mappings: [mapping('main')] },
      }),
    ).toEqual([])
  })
})
