import 'dotenv/config'

import { prisma } from '@/config/prisma.js'
import { makeBitrixClientByDomainAndAppCoode } from '@/shared/main/make-bitrix-client'
import { GENESYS_APP_CODE_ID } from '@/modules/genesys/genesys.constants'
import { normalizeDocument } from '@/modules/genesys/domain/document'

/**
 * Procura CPF/CNPJ em campo custom do card e mede quantos têm máscara.
 *
 * Complementa `measure-genesys-documents`: muito portal brasileiro guarda o
 * documento em `UF_CRM_*` no contato, não no requisito.
 *
 * Uso: yarn tsx src/scripts/measure-genesys-userfields.ts <dominio> [paginas]
 */

const PAGE_SIZE = 50
const DEFAULT_MAX_PAGES = 20

const LIKELY_TITLE = /\b(cpf|cnpj|documento|doc)\b/i

type FieldRow = {
  FIELD_NAME?: string
  label?: string
  type?: string
}

type Tally = {
  preenchidos: number
  invalidos: number
  semMascara: number
  comMascara: number
  amostras: string[]
}

type Client = {
  callMethod(m: string, p: Record<string, unknown>): Promise<unknown>
}

async function main(): Promise<void> {
  const domain = process.argv[2]
  const maxPages = Number(process.argv[3] ?? DEFAULT_MAX_PAGES)

  if (!domain) {
    console.log(
      'Uso: tsx src/scripts/measure-genesys-userfields.ts <dominio> [paginas]',
    )
    return
  }

  const client = await makeBitrixClientByDomainAndAppCoode(
    domain,
    GENESYS_APP_CODE_ID,
  )

  for (const entity of ['contact', 'company'] as const) {
    const fields = await listUserFields(client, entity)
    const likely = fields.filter(f => LIKELY_TITLE.test(labelOf(f)))

    console.log(`\n=== ${entity}: ${fields.length} campos custom ===`)
    for (const f of fields) {
      const mark = LIKELY_TITLE.test(labelOf(f)) ? '*' : ' '
      console.log(`${mark} ${f.FIELD_NAME} "${labelOf(f)}" (${f.type})`)
    }

    for (const field of likely) {
      const code = field.FIELD_NAME
      if (!code) continue

      report(entity, code, await measure(client, entity, code, maxPages))
    }
  }
}

/** `crm.<entity>.fields` e não `userfield.list`: só ele devolve o rótulo legível. */
async function listUserFields(
  client: Client,
  entity: 'contact' | 'company',
): Promise<FieldRow[]> {
  const res = (await client.callMethod(`crm.${entity}.fields`, {})) as {
    result?: Record<
      string,
      { formLabel?: string; title?: string; type?: string }
    >
  }

  const fields = res?.result ?? {}

  return Object.entries(fields)
    .filter(([code]) => code.startsWith('UF_CRM'))
    .map(([code, meta]) => ({
      FIELD_NAME: code,
      label: meta.formLabel ?? meta.title ?? '',
      type: meta.type,
    }))
}

function labelOf(field: FieldRow): string {
  return field.label ?? ''
}

async function measure(
  client: Client,
  entity: 'contact' | 'company',
  fieldCode: string,
  maxPages: number,
): Promise<Tally> {
  const tally: Tally = {
    preenchidos: 0,
    invalidos: 0,
    semMascara: 0,
    comMascara: 0,
    amostras: [],
  }

  for (let page = 0; page < maxPages; page += 1) {
    const res = (await client.callMethod(`crm.${entity}.list`, {
      filter: { [`!${fieldCode}`]: '' },
      select: ['ID', fieldCode],
      start: page * PAGE_SIZE,
    })) as Record<string, unknown>[] | { result?: Record<string, unknown>[] }

    const rows = Array.isArray(res) ? res : (res?.result ?? [])
    if (rows.length === 0) break

    for (const row of rows) {
      const raw = row[fieldCode]
      const value =
        typeof raw === 'string' || typeof raw === 'number' ? String(raw) : ''
      if (value.trim() === '') continue

      tally.preenchidos += 1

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

    if (rows.length < PAGE_SIZE) break
  }

  return tally
}

function report(entity: string, fieldCode: string, t: Tally): void {
  const validos = t.semMascara + t.comMascara
  const pct = (n: number) =>
    validos === 0 ? '—' : `${((n / validos) * 100).toFixed(1)}%`

  console.log(`\n── ${entity} · ${fieldCode} ──`)
  console.log(`preenchidos:        ${t.preenchidos}`)
  console.log(`  inválidos:        ${t.invalidos}`)
  console.log(`  documentos ok:    ${validos}`)
  console.log(`    sem máscara:    ${t.semMascara}  (${pct(t.semMascara)})`)
  console.log(`    com máscara:    ${t.comMascara}  (${pct(t.comMascara)})`)
  if (t.amostras.length > 0) {
    console.log(`  amostras: ${t.amostras.join(', ')}`)
  }
}

main()
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
