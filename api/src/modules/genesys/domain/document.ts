export type DocumentType = 'CPF' | 'CNPJ'

export type NormalizedDocument = {
  value: string
  type: DocumentType
}

/**
 * Só dígitos: o Bitrix grava com a máscara que o usuário digitou e a URA manda
 * limpo, então comparar o valor cru erra na maioria dos cadastros.
 */
export function normalizeDocument(raw: string): NormalizedDocument | null {
  const digits = raw.replace(/\D/g, '')

  if (digits.length === 11) return { value: digits, type: 'CPF' }
  if (digits.length === 14) return { value: digits, type: 'CNPJ' }

  return null
}

/**
 * Dígito repetido (`00000000000`, `11111111111`) é placeholder de cadastro, não
 * documento. Indexar junta clientes sem relação sob a mesma chave.
 */
export function isPlaceholderDocument(digits: string): boolean {
  return /^(\d)\1+$/.test(digits)
}

/** Contato e Empresa vêm antes de Lead quando o mesmo documento está nos dois. */
export const ENTITY_TYPE_PRECEDENCE: Record<number, number> = {
  3: 0, // contato
  4: 1, // empresa
  1: 2, // lead
}

export function compareByPrecedence(a: number, b: number): number {
  return (ENTITY_TYPE_PRECEDENCE[a] ?? 99) - (ENTITY_TYPE_PRECEDENCE[b] ?? 99)
}
