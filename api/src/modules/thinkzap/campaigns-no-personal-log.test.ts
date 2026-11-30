import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * O detalhe da campanha traz telefone de contato e a lista de destinatários, o texto
 * renderizado. Nada disso pode ir para log, e a forma mais segura de garantir é que o
 * caminho de leitura da aba **não tenha log nenhum**: sem `logger`, não há como um
 * campo novo vazar por ele.
 *
 * Se um dia um desses arquivos precisar logar, o teste falha de propósito: o log deve
 * carregar só contagem, filtros e ids, e a mudança merece uma revisão consciente.
 */
const READ_PATH = [
  'application/list-campaigns.ts',
  'application/get-campaign.ts',
  'application/list-campaign-recipients.ts',
  'application/helpers/campaign-view.ts',
  'presentation/controllers/campaigns.controllers.ts',
  'infra/persistence/repositories/prisma-campaign.repository.ts',
  'domain/campaign-list-filters.ts',
  'main/make-campaign-controllers.ts',
]

describe('caminho de leitura da aba Campanhas', () => {
  it.each(READ_PATH)('%s não registra log', file => {
    const source = readFileSync(join(__dirname, file), 'utf8')

    expect(source).not.toMatch(/logger|console\.|\.(info|warn|error|debug)\(/i)
  })
})
