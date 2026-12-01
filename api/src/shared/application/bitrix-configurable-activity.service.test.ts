import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../infra/logger', () => ({
  apiLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}))

import {
  ActivityRejectedError,
  type ActivityLayout,
} from '../data/contracts/send-activity'
import type { BitrixClient } from '../infra/clients/bitrix.client'
import {
  BitrixConfigurableActivityService,
  type ActivityBrand,
} from './bitrix-configurable-activity.service'

const BRAND: ActivityBrand = {
  icon: { code: 'brand_icon', pngBase64: 'ICONPNG', fallbackCode: 'info' },
  logo: {
    code: 'brand_logo',
    pngBase64: 'LOGOPNG',
    fallbackCode: 'notification',
  },
}

const layout = (): ActivityLayout => ({
  icon: { code: 'brand_icon' },
  header: { title: 'Mensagem enviada' },
  body: {
    logo: { code: 'brand_logo' },
    blocks: { to: { type: 'text', properties: { value: '5543' } } },
  },
})

const NOT_FOUND = new Error(
  'Bitrix error: 400 - {"error":"NOT_FOUND","error_description":"x"}',
)

type Call = [string, Record<string, unknown>]

/** Cada portal usa a própria chave, porque o cache do registro vive no módulo. */
let portalSeq = 0

function setup(
  handler: (method: string, params: Record<string, unknown>) => unknown,
) {
  const callMethod = vi.fn((method: string, params: unknown) =>
    Promise.resolve().then(() =>
      handler(method, params as Record<string, unknown>),
    ),
  )
  const service = new BitrixConfigurableActivityService(
    { callMethod } as unknown as Pick<BitrixClient, 'callMethod'>,
    `portal-${++portalSeq}.bitrix24.com`,
    BRAND,
  )
  const calls = () => callMethod.mock.calls as unknown as Call[]
  const ofMethod = (method: string) =>
    calls().filter(([called]) => called === method)
  return { service, callMethod, calls, ofMethod }
}

/** Portal com o ícone e o logo já registrados e a criação aceita. */
const registered =
  (extra: (method: string) => unknown = () => undefined) =>
  (method: string) => {
    const custom = extra(method)
    if (custom !== undefined) return custom
    if (method.endsWith('.get')) return { result: {} }
    if (method === 'crm.activity.configurable.add') {
      return { result: { activity: { id: 321 } } }
    }
    if (method === 'crm.activity.configurable.update') {
      return { result: { activity: { id: 321 } } }
    }
    return { result: {} }
  }

beforeEach(() => vi.clearAllMocks())

describe('BitrixConfigurableActivityService.publish', () => {
  it('cria a atividade no registro, como concluída, com o executor responsável', async () => {
    const { service, ofMethod } = setup(registered())

    const published = await service.publish({
      ownerTypeId: 3,
      ownerId: 9448,
      responsibleId: 7,
      layout: layout(),
    })

    expect(published).toEqual({ activityId: '321' })
    expect(ofMethod('crm.activity.configurable.add')[0]?.[1]).toMatchObject({
      ownerTypeId: 3,
      ownerId: 9448,
      fields: {
        typeId: 'CONFIGURABLE',
        completed: true,
        isIncomingChannel: 'N',
        responsibleId: 7,
      },
    })
  })

  it('sem executor, não manda responsibleId', async () => {
    const { service, ofMethod } = setup(registered())

    await service.publish({ ownerTypeId: 3, ownerId: 1, layout: layout() })

    const fields = ofMethod('crm.activity.configurable.add')[0]?.[1]
      .fields as Record<string, unknown>
    expect(fields).not.toHaveProperty('responsibleId')
  })

  it('portal com o ícone e o logo registrados: só consulta, não registra de novo', async () => {
    const { service, ofMethod } = setup(registered())

    await service.publish({ ownerTypeId: 3, ownerId: 1, layout: layout() })

    expect(ofMethod('crm.timeline.icon.get')).toHaveLength(1)
    expect(ofMethod('crm.timeline.logo.get')).toHaveLength(1)
    expect(ofMethod('crm.timeline.icon.add')).toHaveLength(0)
    expect(ofMethod('crm.timeline.logo.add')).toHaveLength(0)
  })

  it('portal sem o ícone e o logo: registra os dois com o PNG da marca', async () => {
    const { service, ofMethod } = setup(method => {
      if (method.endsWith('.get')) throw NOT_FOUND
      return registered()(method)
    })

    await service.publish({ ownerTypeId: 3, ownerId: 1, layout: layout() })

    expect(ofMethod('crm.timeline.icon.add')[0]?.[1]).toEqual({
      code: 'brand_icon',
      fileContent: 'ICONPNG',
    })
    expect(ofMethod('crm.timeline.logo.add')[0]?.[1]).toEqual({
      code: 'brand_logo',
      fileContent: 'LOGOPNG',
    })
    const sent = ofMethod('crm.activity.configurable.add')[0]?.[1]
      .layout as ActivityLayout
    expect(sent.icon.code).toBe('brand_icon')
    expect(sent.body.logo.code).toBe('brand_logo')
  })

  it('a resposta com error no corpo também conta como ausente', async () => {
    const { service, ofMethod } = setup(method => {
      if (method.endsWith('.get')) return { error: 'NOT_FOUND' }
      return registered()(method)
    })

    await service.publish({ ownerTypeId: 3, ownerId: 1, layout: layout() })

    expect(ofMethod('crm.timeline.logo.add')).toHaveLength(1)
  })

  it('logo que o usuário não pode registrar: usa o código de sistema só do logo', async () => {
    const { service, ofMethod } = setup(method => {
      if (method === 'crm.timeline.logo.get') throw NOT_FOUND
      if (method === 'crm.timeline.logo.add') {
        throw new Error('Bitrix error: 403 - {"error":"ACCESS_DENIED"}')
      }
      return registered()(method)
    })

    const published = await service.publish({
      ownerTypeId: 3,
      ownerId: 1,
      layout: layout(),
    })

    expect(published).toEqual({ activityId: '321' })
    const sent = ofMethod('crm.activity.configurable.add')[0]?.[1]
      .layout as ActivityLayout
    expect(sent.body.logo.code).toBe('notification')
    expect(sent.icon.code).toBe('brand_icon')
  })

  it('o resultado do registro fica em cache: a segunda atividade não consulta de novo', async () => {
    const { service, ofMethod } = setup(registered())

    await service.publish({ ownerTypeId: 3, ownerId: 1, layout: layout() })
    await service.publish({ ownerTypeId: 3, ownerId: 2, layout: layout() })

    expect(ofMethod('crm.timeline.icon.get')).toHaveLength(1)
    expect(ofMethod('crm.activity.configurable.add')).toHaveLength(2)
  })

  it('o Bitrix devolve erro no corpo: recusa, sem gravar', async () => {
    const { service } = setup(
      registered(method =>
        method === 'crm.activity.configurable.add'
          ? { error: 'WRONG_FIELD_VALUE', error_description: 'x' }
          : undefined,
      ),
    )

    await expect(
      service.publish({ ownerTypeId: 3, ownerId: 1, layout: layout() }),
    ).rejects.toBeInstanceOf(ActivityRejectedError)
  })

  it('erro 4xx do Bitrix é recusa', async () => {
    const { service } = setup(
      registered(method => {
        if (method === 'crm.activity.configurable.add') {
          throw new Error(
            'Bitrix error: 400 - {"error":"FIELD_IS_REQUIRED","error_description":"x"}',
          )
        }
        return undefined
      }),
    )

    await expect(
      service.publish({ ownerTypeId: 3, ownerId: 1, layout: layout() }),
    ).rejects.toBeInstanceOf(ActivityRejectedError)
  })

  it('erro de rede é falha ambígua: devolve null, sem recusar', async () => {
    const { service } = setup(
      registered(method => {
        if (method === 'crm.activity.configurable.add') {
          throw new Error('socket hang up')
        }
        return undefined
      }),
    )

    await expect(
      service.publish({ ownerTypeId: 3, ownerId: 1, layout: layout() }),
    ).resolves.toBeNull()
  })

  it('erro 5xx é falha ambígua', async () => {
    const { service } = setup(
      registered(method => {
        if (method === 'crm.activity.configurable.add') {
          throw new Error('Bitrix error: 502 - bad gateway')
        }
        return undefined
      }),
    )

    await expect(
      service.publish({ ownerTypeId: 3, ownerId: 1, layout: layout() }),
    ).resolves.toBeNull()
  })

  it('resposta sem id da atividade devolve null', async () => {
    const { service } = setup(
      registered(method =>
        method === 'crm.activity.configurable.add' ? { result: {} } : undefined,
      ),
    )

    await expect(
      service.publish({ ownerTypeId: 3, ownerId: 1, layout: layout() }),
    ).resolves.toBeNull()
  })
})

describe('BitrixConfigurableActivityService.update', () => {
  it('edita a atividade com fields e layout, que o Bitrix exige juntos', async () => {
    const { service, ofMethod } = setup(registered())

    const updated = await service.update({
      activityId: '321',
      responsibleId: 7,
      layout: layout(),
    })

    expect(updated).toBe(true)
    expect(ofMethod('crm.activity.configurable.update')[0]?.[1]).toMatchObject({
      id: 321,
      fields: { typeId: 'CONFIGURABLE', completed: true, responsibleId: 7 },
      layout: { header: { title: 'Mensagem enviada' } },
    })
  })

  it('atividade que não existe mais devolve false', async () => {
    const { service } = setup(
      registered(method => {
        if (method === 'crm.activity.configurable.update') throw NOT_FOUND
        return undefined
      }),
    )

    await expect(
      service.update({ activityId: '321', layout: layout() }),
    ).resolves.toBe(false)
  })

  it('NOT_FOUND no corpo da resposta também devolve false', async () => {
    const { service } = setup(
      registered(method =>
        method === 'crm.activity.configurable.update'
          ? { error: 'NOT_FOUND' }
          : undefined,
      ),
    )

    await expect(
      service.update({ activityId: '321', layout: layout() }),
    ).resolves.toBe(false)
  })

  it('outra falha sobe, para o job tentar de novo', async () => {
    const { service } = setup(
      registered(method => {
        if (method === 'crm.activity.configurable.update') {
          throw new Error('socket hang up')
        }
        return undefined
      }),
    )

    await expect(
      service.update({ activityId: '321', layout: layout() }),
    ).rejects.toThrow('socket hang up')
  })

  it('erro no corpo que não é NOT_FOUND sobe', async () => {
    const { service } = setup(
      registered(method =>
        method === 'crm.activity.configurable.update'
          ? { error: 'ERROR_WRONG_APPLICATION', error_description: 'x' }
          : undefined,
      ),
    )

    await expect(
      service.update({ activityId: '321', layout: layout() }),
    ).rejects.toThrow('ERROR_WRONG_APPLICATION')
  })
})
