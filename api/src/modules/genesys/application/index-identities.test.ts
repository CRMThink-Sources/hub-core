import { describe, expect, it, vi } from 'vitest'
import { indexIdentities } from './index-identities'
import type {
  IdentityEntry,
  IdentityIndexRepository,
  IdentitySource,
} from '../domain/repositories/identity.repository'

const SOURCE: IdentitySource = {
  id: 's1',
  kind: 'REQUISITE',
  presetId: 1,
  fieldCode: 'RQ_INN',
  entityTypeId: null,
}

function makeIndex() {
  const saved: IdentityEntry[] = []
  const upsertMany = vi.fn(
    (_appId: string, entries: IdentityEntry[], _seenAt: Date) => {
      saved.push(...entries)
      return Promise.resolve(entries.length)
    },
  )
  const deleteNotSeenSince = vi.fn((_appId: string, _seenAt: Date) =>
    Promise.resolve(2),
  )

  const index: IdentityIndexRepository = {
    upsertMany,
    findByDocument: vi.fn(() => Promise.resolve([])),
    findByEntity: vi.fn(() => Promise.resolve([])),
    countByAppId: vi.fn(() => Promise.resolve(saved.length)),
    deleteNotSeenSince,
  }

  return { index, saved, upsertMany, deleteNotSeenSince }
}

function row(over: Record<string, unknown> = {}) {
  return {
    ID: '1',
    ENTITY_TYPE_ID: '3',
    ENTITY_ID: '10',
    RQ_NAME: 'Maria Oliveira',
    RQ_INN: '123.456.789-01',
    ...over,
  }
}

function clientWith(pages: Record<string, unknown>[][]) {
  let call = 0
  return {
    callMethod: vi.fn(() => Promise.resolve({ result: pages[call++] ?? [] })),
  }
}

describe('indexIdentities', () => {
  it('normaliza a máscara antes de indexar', async () => {
    const { index, saved } = makeIndex()

    await indexIdentities({ client: clientWith([[row()]]), index }, 'app-1', [
      SOURCE,
    ])

    expect(saved[0]).toMatchObject({
      docNormalized: '12345678901',
      docType: 'CPF',
      entityTypeId: 3,
      entityId: '10',
    })
  })

  // Cadastro com `00000000000` junta clientes sem relação sob a mesma chave.
  it('descarta documento inválido e placeholder', async () => {
    const { index, saved } = makeIndex()

    const result = await indexIdentities(
      {
        client: clientWith([
          [
            row({ RQ_INN: '00000000000' }),
            row({ RQ_INN: '123' }),
            row({ RQ_INN: '' }),
          ],
        ]),
        index,
      },
      'app-1',
      [SOURCE],
    )

    expect(saved).toEqual([])
    expect(result).toMatchObject({ scanned: 3, indexed: 0, skipped: 3 })
  })

  // Por posição, registro apagado no meio desloca a lista e um fica sem ler.
  it('pagina pelo último ID lido enquanto a página vier cheia', async () => {
    const { index } = makeIndex()
    const full = Array.from({ length: 50 }, (_, i) =>
      row({ ID: String(i + 1), ENTITY_ID: String(i) }),
    )
    const client = clientWith([full, [row({ ID: '51', ENTITY_ID: '999' })]])

    const result = await indexIdentities({ client, index }, 'app-1', [SOURCE])

    expect(result.scanned).toBe(51)
    expect(client.callMethod).toHaveBeenLastCalledWith(
      'crm.requisite.list',
      expect.objectContaining({
        filter: { PRESET_ID: 1, '>ID': 50 },
        order: { ID: 'ASC' },
        start: -1,
      }),
    )
  })

  it('não poda quando a página cheia vem sem ID crescente', async () => {
    const { index, deleteNotSeenSince } = makeIndex()
    const full = Array.from({ length: 50 }, () => row({ ID: '7' }))

    await expect(
      indexIdentities({ client: clientWith([full, full]), index }, 'app-1', [
        SOURCE,
      ]),
    ).rejects.toThrow('Paginação sem ID crescente')
    expect(deleteNotSeenSince).not.toHaveBeenCalled()
  })

  it('indexa campo custom do contato pelo ID do card', async () => {
    const { index, saved } = makeIndex()

    await indexIdentities(
      {
        client: clientWith([
          [
            {
              ID: '4821',
              NAME: 'Maria',
              LAST_NAME: 'Oliveira',
              RQ_INN: '362.851.629-30',
            },
          ],
        ]),
        index,
      },
      'app-1',
      [
        {
          ...SOURCE,
          kind: 'USERFIELD',
          presetId: null,
          entityTypeId: 3,
          fieldCode: 'RQ_INN',
        },
      ],
    )

    expect(saved[0]).toMatchObject({
      docNormalized: '36285162930',
      entityTypeId: 3,
      entityId: '4821',
      displayName: 'Maria Oliveira',
      source: 'userfield:3:RQ_INN',
    })
  })

  // Varrer a base inteira seriam 1.600 requisições onde 20 bastam.
  it('pede ao Bitrix só os cards com o documento preenchido', async () => {
    const { index } = makeIndex()
    const client = clientWith([[]])

    await indexIdentities({ client, index }, 'app-1', [
      {
        ...SOURCE,
        kind: 'USERFIELD',
        presetId: null,
        entityTypeId: 3,
        fieldCode: 'UF_CRM_1',
      },
    ])

    expect(client.callMethod).toHaveBeenCalledWith(
      'crm.contact.list',
      expect.objectContaining({ filter: { '!UF_CRM_1': '', '>ID': 0 } }),
    )
  })

  describe('limpeza do que a varredura não viu', () => {
    it('apaga, no fim, o que ficou com marca anterior à varredura', async () => {
      const { index, upsertMany, deleteNotSeenSince } = makeIndex()

      const result = await indexIdentities(
        { client: clientWith([[row()]]), index },
        'app-1',
        [SOURCE],
      )

      const seenAt = upsertMany.mock.calls[0]?.[2]
      expect(seenAt).toBeInstanceOf(Date)
      expect(deleteNotSeenSince).toHaveBeenCalledWith('app-1', seenAt)
      expect(result.removed).toBe(2)
    })

    // Sem fonte nenhuma, tudo que está no índice é de fonte removida.
    it('sem fontes, esvazia o índice', async () => {
      const { index, deleteNotSeenSince } = makeIndex()

      await indexIdentities({ client: clientWith([]), index }, 'app-1', [])

      expect(deleteNotSeenSince).toHaveBeenCalled()
    })

    it('não apaga nada quando a varredura para no meio', async () => {
      const { index, deleteNotSeenSince } = makeIndex()
      const client = {
        callMethod: vi.fn(() => Promise.reject(new Error('QUERY_LIMIT'))),
      }

      await expect(
        indexIdentities({ client, index }, 'app-1', [SOURCE]),
      ).rejects.toThrow('QUERY_LIMIT')
      expect(deleteNotSeenSince).not.toHaveBeenCalled()
    })
  })

  describe('nome exibido', () => {
    it('não usa o rótulo do requisito nem string vazia', async () => {
      const { index, saved } = makeIndex()

      await indexIdentities(
        {
          client: clientWith([
            [
              row({
                RQ_COMPANY_NAME: '',
                RQ_NAME: '',
                NAME: 'Pessoa Física',
                RQ_FIRST_NAME: 'Maria',
                RQ_LAST_NAME: 'Oliveira',
              }),
            ],
          ]),
          index,
        },
        'app-1',
        [SOURCE],
      )

      expect(saved[0]?.displayName).toBe('Maria Oliveira')
    })

    it('corta nome maior que a coluna', async () => {
      const { index, saved } = makeIndex()

      await indexIdentities(
        {
          client: clientWith([[row({ RQ_COMPANY_NAME: 'A'.repeat(300) })]]),
          index,
        },
        'app-1',
        [SOURCE],
      )

      expect(saved[0]?.displayName).toHaveLength(191)
    })

    it('empresa usa o título do card', async () => {
      const { index, saved } = makeIndex()

      await indexIdentities(
        {
          client: clientWith([
            [
              {
                ID: '7',
                TITLE: 'Acme Ltda',
                NAME: '',
                RQ_INN: '11.222.333/0001-81',
              },
            ],
          ]),
          index,
        },
        'app-1',
        [
          {
            ...SOURCE,
            kind: 'USERFIELD',
            presetId: null,
            entityTypeId: 4,
            fieldCode: 'RQ_INN',
          },
        ],
      )

      expect(saved[0]?.displayName).toBe('Acme Ltda')
    })
  })
})
