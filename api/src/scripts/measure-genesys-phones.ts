import 'dotenv/config'

import { prisma } from '@/config/prisma.js'
import { makeBitrixClientByDomainAndAppCoode } from '@/shared/main/make-bitrix-client'
import { GENESYS_APP_CODE_ID } from '@/modules/genesys/genesys.constants'

/**
 * Mede o formato dos telefones do portal e quantos números se repetem entre cards.
 *
 * Responde os itens 3 e 4 de INTEGRACAO_GENESYS_CRM_FINK.md: o screen pop por ANI
 * só acha quem está no mesmo formato que o Genesys envia, e só é seguro quando o
 * número identifica um card só.
 *
 * Uso: yarn tsx src/scripts/measure-genesys-phones.ts <dominio> [paginas]
 */

const PAGE_SIZE = 50
const DEFAULT_MAX_PAGES = 40

const ENTITIES = [
  { entity: 'contact', entityTypeId: 3, label: 'Contato' },
  { entity: 'company', entityTypeId: 4, label: 'Empresa' },
  { entity: 'lead', entityTypeId: 1, label: 'Lead' },
] as const

type PhoneField = { VALUE?: string; VALUE_TYPE?: string }
type Row = {
  ID?: string | number
  TITLE?: string
  NAME?: string
  LAST_NAME?: string
  PHONE?: PhoneField[]
}

type Client = {
  callMethod(m: string, p: Record<string, unknown>): Promise<unknown>
}

type Formato = {
  e164: number
  digitosComDdi: number
  digitosSemDdi: number
  comMascara: number
  curtoDemais: number
}

type Registro = { entityTypeId: number; entityId: string; label: string }

const tally: Formato = {
  e164: 0,
  digitosComDdi: 0,
  digitosSemDdi: 0,
  comMascara: 0,
  curtoDemais: 0,
}

/** Número normalizado → cards que o têm. Base da contagem de ambiguidade. */
const porNumero = new Map<string, Registro[]>()
const amostras: string[] = []

async function main(): Promise<void> {
  const domain = process.argv[2]
  const maxPages = Number(process.argv[3] ?? DEFAULT_MAX_PAGES)

  if (!domain) {
    console.log(
      'Uso: tsx src/scripts/measure-genesys-phones.ts <dominio> [paginas]',
    )
    return
  }

  const client = await makeBitrixClientByDomainAndAppCoode(
    domain,
    GENESYS_APP_CODE_ID,
  )

  for (const { entity, entityTypeId, label } of ENTITIES) {
    const total = await scan(client, entity, entityTypeId, label, maxPages)
    console.log(`${label}: ${total} cards com telefone`)
  }

  report()
}

async function scan(
  client: Client,
  entity: string,
  entityTypeId: number,
  label: string,
  maxPages: number,
): Promise<number> {
  let total = 0

  for (let page = 0; page < maxPages; page += 1) {
    const res = (await client.callMethod(`crm.${entity}.list`, {
      filter: { '!PHONE': '' },
      select: ['ID', 'TITLE', 'NAME', 'LAST_NAME', 'PHONE'],
      start: page * PAGE_SIZE,
    })) as Row[] | { result?: Row[] }

    const rows = Array.isArray(res) ? res : (res?.result ?? [])
    if (rows.length === 0) break

    for (const row of rows) {
      total += 1
      for (const phone of row.PHONE ?? []) {
        classify(phone.VALUE ?? '', row, entityTypeId, label)
      }
    }

    if (rows.length < PAGE_SIZE) break
  }

  return total
}

function classify(
  raw: string,
  row: Row,
  entityTypeId: number,
  label: string,
): void {
  const value = raw.trim()
  if (!value) return

  const digits = value.replace(/\D/g, '')
  if (digits.length < 8) {
    tally.curtoDemais += 1
    return
  }

  if (/^\+\d{8,15}$/.test(value)) {
    tally.e164 += 1
  } else if (/^\d+$/.test(value)) {
    if (digits.startsWith('55') && digits.length >= 12) tally.digitosComDdi += 1
    else tally.digitosSemDdi += 1
  } else {
    tally.comMascara += 1
    if (amostras.length < 6) amostras.push(value)
  }

  // Compara pelos últimos 10 dígitos: é o que sobra igual entre `+5511988887777`,
  // `11988887777` e `(11) 98888-7777`.
  const chave = digits.slice(-10)
  const lista = porNumero.get(chave) ?? []
  lista.push({ entityTypeId, entityId: String(row.ID ?? ''), label })
  porNumero.set(chave, lista)
}

function report(): void {
  const total =
    tally.e164 + tally.digitosComDdi + tally.digitosSemDdi + tally.comMascara
  const pct = (n: number) =>
    total === 0 ? '—' : `${((n / total) * 100).toFixed(1)}%`

  console.log(`\n══ formato dos telefones (${total} números) ══`)
  console.log(`  E.164 (+55…):        ${tally.e164}  (${pct(tally.e164)})`)
  console.log(
    `  dígitos com DDI:     ${tally.digitosComDdi}  (${pct(tally.digitosComDdi)})`,
  )
  console.log(
    `  dígitos sem DDI:     ${tally.digitosSemDdi}  (${pct(tally.digitosSemDdi)})`,
  )
  console.log(
    `  com máscara:         ${tally.comMascara}  (${pct(tally.comMascara)})`,
  )
  console.log(`  curtos (ramal?):     ${tally.curtoDemais}`)
  if (amostras.length > 0) console.log(`  amostras: ${amostras.join(' · ')}`)

  const repetidos = [...porNumero.entries()].filter(([, v]) => {
    const unicos = new Set(v.map(r => `${r.entityTypeId}:${r.entityId}`))
    return unicos.size > 1
  })

  const numeros = porNumero.size
  const pctRep =
    numeros === 0 ? '—' : `${((repetidos.length / numeros) * 100).toFixed(1)}%`

  console.log(`\n══ ambiguidade ══`)
  console.log(`  números distintos:   ${numeros}`)
  console.log(`  em 2+ cards:         ${repetidos.length}  (${pctRep})`)

  for (const [numero, regs] of repetidos.slice(0, 5)) {
    const unicos = [...new Set(regs.map(r => `${r.label} ${r.entityId}`))]
    console.log(`    …${numero}: ${unicos.join(', ')}`)
  }
}

main()
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
