import 'dotenv/config'

import { prisma } from '@/config/prisma.js'
import { makeBitrixClientByDomainAndAppCoode } from '@/shared/main/make-bitrix-client'
import { GENESYS_APP_CODE_ID } from '@/modules/genesys/genesys.constants'
import { discoverIdentitySources } from '@/modules/genesys/application/discover-identity-sources'
import { normalizeDocument } from '@/modules/genesys/domain/document'

/**
 * Mede quantos CPF/CNPJ do portal estão gravados com máscara.
 *
 * Decide se o índice local se paga: sem máscara, um GET filtrado no Bitrix
 * resolveria a identificação e o índice vira complexidade desnecessária.
 *
 * Uso: yarn tsx src/scripts/measure-genesys-documents.ts <dominio>
 */

const PAGE_SIZE = 50

type Row = Record<string, unknown> & {
  ENTITY_TYPE_ID?: string | number
  ENTITY_ID?: string | number
}

type Tally = {
  total: number
  vazios: number
  invalidos: number
  semMascara: number
  comMascara: number
  amostras: string[]
}

async function main(): Promise<void> {
  const domain = process.argv[2]
  if (!domain) {
    console.log('Uso: tsx src/scripts/measure-genesys-documents.ts <dominio>')
    return
  }

  const client = await makeBitrixClientByDomainAndAppCoode(
    domain,
    GENESYS_APP_CODE_ID,
  )

  const candidates = (await discoverIdentitySources(client)).filter(
    c => c.kind === 'REQUISITE' && c.presetId !== null,
  )
  const likely = candidates.filter(c => c.likely)

  console.log(`\nPresets/campos encontrados: ${candidates.length}`)
  for (const c of candidates) {
    const mark = c.likely ? '*' : ' '
    console.log(
      `${mark} preset ${c.presetId} (${c.ownerLabel}) → ${c.fieldCode} "${c.fieldTitle}"`,
    )
  }

  const alvo = likely.length > 0 ? likely : candidates

  for (const source of alvo) {
    const presetId = source.presetId ?? 0
    report(
      presetId,
      source.fieldCode,
      await measure(client, presetId, source.fieldCode),
    )
  }
}

async function measure(
  client: {
    callMethod(m: string, p: Record<string, unknown>): Promise<unknown>
  },
  presetId: number,
  fieldCode: string,
): Promise<Tally> {
  const tally: Tally = {
    total: 0,
    vazios: 0,
    invalidos: 0,
    semMascara: 0,
    comMascara: 0,
    amostras: [],
  }

  let start = 0

  for (;;) {
    const res = (await client.callMethod('crm.requisite.list', {
      filter: { PRESET_ID: presetId },
      select: ['ENTITY_TYPE_ID', 'ENTITY_ID', fieldCode],
      start,
    })) as Row[] | { result?: Row[] }

    const page = Array.isArray(res) ? res : (res?.result ?? [])
    if (page.length === 0) break

    for (const row of page) {
      tally.total += 1

      const raw = row[fieldCode]
      const value =
        typeof raw === 'string' || typeof raw === 'number' ? String(raw) : ''
      if (value.trim() === '') {
        tally.vazios += 1
        continue
      }

      if (!normalizeDocument(value)) {
        tally.invalidos += 1
        continue
      }

      if (/^\d+$/.test(value)) {
        tally.semMascara += 1
      } else {
        tally.comMascara += 1
        if (tally.amostras.length < 5) tally.amostras.push(value)
      }
    }

    if (page.length < PAGE_SIZE) break
    start += PAGE_SIZE
  }

  return tally
}

function report(presetId: number, fieldCode: string, t: Tally): void {
  const preenchidos = t.semMascara + t.comMascara
  const pct = (n: number) =>
    preenchidos === 0 ? '—' : `${((n / preenchidos) * 100).toFixed(1)}%`

  console.log(`\n── preset ${presetId} · ${fieldCode} ──`)
  console.log(`requisitos varridos: ${t.total}`)
  console.log(`  vazios:            ${t.vazios}`)
  console.log(`  inválidos:         ${t.invalidos}`)
  console.log(`  documentos válidos: ${preenchidos}`)
  console.log(`    sem máscara:     ${t.semMascara}  (${pct(t.semMascara)})`)
  console.log(`    com máscara:     ${t.comMascara}  (${pct(t.comMascara)})`)
  if (t.amostras.length > 0) {
    console.log(`  amostras com máscara: ${t.amostras.join(', ')}`)
  }
}

main()
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
