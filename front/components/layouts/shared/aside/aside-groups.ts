export type AsideGroup<T> = {
  /** Chave de tradução do rótulo da seção; `null` = itens do topo, sem rótulo. */
  key: string | null
  links: T[]
}

/**
 * Junta os itens do menu em seções, na ordem em que cada seção aparece pela primeira
 * vez; dentro de cada uma o item mantém a ordem original. Recebe os links **já
 * filtrados** (por permissão, por exemplo): uma seção cujos itens todos saíram nem
 * chega a existir, então o menu nunca mostra um rótulo sem item embaixo.
 */
export function groupAsideLinks<T extends { group?: string }>(
  links: readonly T[],
): AsideGroup<T>[] {
  const groups: AsideGroup<T>[] = []
  for (const link of links) {
    const key = link.group ?? null
    const existing = groups.find(group => group.key === key)
    if (existing) existing.links.push(link)
    else groups.push({ key, links: [link] })
  }
  return groups
}
