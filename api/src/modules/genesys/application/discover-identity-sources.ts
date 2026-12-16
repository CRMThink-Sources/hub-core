import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'

export type IdentitySourceCandidate = {
  kind: 'REQUISITE' | 'USERFIELD'
  presetId: number | null
  /** Nome do preset ou da entidade, para a tela. */
  ownerLabel: string
  entityTypeId: number | null
  fieldCode: string
  fieldTitle: string
  /** `true` quando o nome ou o rótulo indica CPF/CNPJ. */
  likely: boolean
}

type PresetRow = { ID?: string | number; NAME?: string }
type PresetFieldRow = { FIELD_NAME?: string; FIELD_TITLE?: string }
type FieldMeta = { formLabel?: string; title?: string; type?: string }

/** Campos que os presets brasileiros usam para CPF/CNPJ. */
const LIKELY_FIELD_CODES = ['RQ_INN', 'RQ_CPF', 'RQ_CNPJ', 'RQ_OGRN']
const LIKELY_TITLE = /\b(cpf|cnpj)\b/i

/** Onde um campo custom de documento costuma morar. */
const USERFIELD_ENTITIES = [
  { entity: 'contact', entityTypeId: 3, label: 'Contato' },
  { entity: 'company', entityTypeId: 4, label: 'Empresa' },
  { entity: 'lead', entityTypeId: 1, label: 'Lead' },
] as const

/**
 * Varre requisitos e campos custom à procura de onde mora o CPF/CNPJ.
 *
 * Devolve tudo, marcando os prováveis: um portal pode ter meia dúzia de campos
 * "CPF" criados por pessoas diferentes, e só o admin sabe qual vale.
 */
export async function discoverIdentitySources(
  client: BitrixMethodCaller,
): Promise<IdentitySourceCandidate[]> {
  return [
    ...(await discoverRequisiteFields(client)),
    ...(await discoverUserFields(client)),
  ]
}

async function discoverRequisiteFields(
  client: BitrixMethodCaller,
): Promise<IdentitySourceCandidate[]> {
  const candidates: IdentitySourceCandidate[] = []

  for (const preset of await listPresets(client)) {
    const presetId = Number(preset.ID)
    if (!presetId) continue

    for (const field of await listPresetFields(client, presetId)) {
      const fieldCode = field.FIELD_NAME ?? ''
      if (!fieldCode) continue

      const fieldTitle = field.FIELD_TITLE ?? ''

      candidates.push({
        kind: 'REQUISITE',
        presetId,
        ownerLabel: preset.NAME ?? `Preset ${presetId}`,
        entityTypeId: null,
        fieldCode,
        fieldTitle,
        likely:
          LIKELY_FIELD_CODES.includes(fieldCode) ||
          LIKELY_TITLE.test(fieldTitle),
      })
    }
  }

  return candidates
}

/**
 * Só os prováveis: um portal tem centenas de `UF_CRM_*`, e listar todos
 * transformaria a tela de setup num despejo ilegível.
 */
async function discoverUserFields(
  client: BitrixMethodCaller,
): Promise<IdentitySourceCandidate[]> {
  const candidates: IdentitySourceCandidate[] = []

  for (const { entity, entityTypeId, label } of USERFIELD_ENTITIES) {
    for (const [fieldCode, meta] of await listEntityFields(client, entity)) {
      if (!fieldCode.startsWith('UF_CRM')) continue

      const fieldTitle = meta.formLabel ?? meta.title ?? ''
      if (!LIKELY_TITLE.test(fieldTitle)) continue

      candidates.push({
        kind: 'USERFIELD',
        presetId: null,
        ownerLabel: label,
        entityTypeId,
        fieldCode,
        fieldTitle,
        likely: true,
      })
    }
  }

  return candidates
}

async function listPresets(client: BitrixMethodCaller): Promise<PresetRow[]> {
  const res = (await client.callMethod('crm.requisite.preset.list', {
    select: ['ID', 'NAME', 'COUNTRY_ID'],
  })) as PresetRow[] | { result?: PresetRow[] }

  return Array.isArray(res) ? res : (res?.result ?? [])
}

async function listPresetFields(
  client: BitrixMethodCaller,
  presetId: number,
): Promise<PresetFieldRow[]> {
  const res = (await client.callMethod('crm.requisite.preset.field.list', {
    preset: { ID: presetId },
  })) as PresetFieldRow[] | { result?: PresetFieldRow[] }

  return Array.isArray(res) ? res : (res?.result ?? [])
}

/** `crm.<entity>.fields` e não `userfield.list`: só ele traz o rótulo legível. */
async function listEntityFields(
  client: BitrixMethodCaller,
  entity: string,
): Promise<[string, FieldMeta][]> {
  const res = (await client.callMethod(`crm.${entity}.fields`, {})) as {
    result?: Record<string, FieldMeta>
  }

  return Object.entries(res?.result ?? {})
}
