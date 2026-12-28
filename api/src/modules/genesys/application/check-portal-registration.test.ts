import { beforeEach, describe, expect, it, vi } from 'vitest'

const { HANDLER, envMock } = vi.hoisted(() => {
  const HANDLER = 'https://app.test/widgets/genesys'
  return {
    HANDLER,
    envMock: {
      genesys: {
        placement: { name: 'Ligação', url: HANDLER },
        whatsappPlacement: { name: 'WhatsApp', url: '' },
      },
    },
  }
})

vi.mock('@/config/env', () => ({ env: envMock }))

vi.mock('@/shared/infra/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
  apiLogger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))

import { checkPortalRegistration } from './check-portal-registration'
import { GENESYS_CRM_DETAIL_PLACEMENTS } from './build-crm-detail-placement-bind-params'
import { GENESYS_ACTIVITY_TYPE_ID } from './ensure-genesys-activity-type'

type PortalState = {
  placements?: { placement: string; handler: string }[]
  activityTypes?: { TYPE_ID: string }[]
}

function portal({ placements = [], activityTypes = [] }: PortalState) {
  return {
    callMethod: vi.fn().mockImplementation((method: string) => {
      if (method === 'placement.get') {
        return Promise.resolve({ result: placements })
      }
      if (method === 'crm.activity.type.list') {
        return Promise.resolve({ result: activityTypes })
      }
      return Promise.resolve({})
    }),
  }
}

const allBound = GENESYS_CRM_DETAIL_PLACEMENTS.map(placement => ({
  placement,
  handler: HANDLER,
}))

const WHATSAPP = 'https://app.test/widgets/genesys/whatsapp'

describe('checkPortalRegistration', () => {
  beforeEach(() => {
    envMock.genesys.whatsappPlacement.url = ''
  })

  it('reporta completo quando o portal tem as quatro abas e o tipo', async () => {
    const result = await checkPortalRegistration(
      portal({
        placements: allBound,
        activityTypes: [{ TYPE_ID: GENESYS_ACTIVITY_TYPE_ID }],
      }),
    )

    expect(result).toEqual({
      missingPlacements: [],
      activityTypeRegistered: true,
      complete: true,
    })
  })

  it('nomeia os placements que faltam', async () => {
    const result = await checkPortalRegistration(
      portal({
        placements: allBound.slice(0, 2),
        activityTypes: [{ TYPE_ID: GENESYS_ACTIVITY_TYPE_ID }],
      }),
    )

    expect(result.missingPlacements).toEqual([
      'CRM_DEAL_DETAIL_TAB (Ligação)',
      'CRM_LEAD_DETAIL_TAB (Ligação)',
    ])
    expect(result.complete).toBe(false)
  })

  // Aba existe mas aponta pra URL antiga: visualmente ok, funcionalmente 404.
  it('não conta placement vinculado a outro handler', async () => {
    const result = await checkPortalRegistration(
      portal({
        placements: GENESYS_CRM_DETAIL_PLACEMENTS.map(placement => ({
          placement,
          handler: 'https://tunel-antigo.test/widgets/genesys',
        })),
        activityTypes: [{ TYPE_ID: GENESYS_ACTIVITY_TYPE_ID }],
      }),
    )

    expect(result.missingPlacements).toEqual(
      GENESYS_CRM_DETAIL_PLACEMENTS.map(p => `${p} (Ligação)`),
    )
  })

  it('reporta o tipo de atividade ausente sem derrubar o resto', async () => {
    const result = await checkPortalRegistration(
      portal({ placements: allBound, activityTypes: [] }),
    )

    expect(result.activityTypeRegistered).toBe(false)
    expect(result.missingPlacements).toEqual([])
    expect(result.complete).toBe(false)
  })

  it('cobra a aba de WhatsApp quando o ambiente a declara', async () => {
    envMock.genesys.whatsappPlacement.url = WHATSAPP

    const result = await checkPortalRegistration(
      portal({
        placements: allBound,
        activityTypes: [{ TYPE_ID: GENESYS_ACTIVITY_TYPE_ID }],
      }),
    )

    expect(result.missingPlacements).toEqual(
      GENESYS_CRM_DETAIL_PLACEMENTS.map(p => `${p} (WhatsApp)`),
    )
    expect(result.complete).toBe(false)
  })
})
