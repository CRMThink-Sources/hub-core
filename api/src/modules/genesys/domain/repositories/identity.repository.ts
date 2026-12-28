import type { DocumentType } from '../document'

export type IdentitySource = {
  id: string
  kind: 'REQUISITE' | 'USERFIELD'
  presetId: number | null
  fieldCode: string
  entityTypeId: number | null
}

export type IdentitySourceInput = Omit<IdentitySource, 'id'>

export type IdentityEntry = {
  docNormalized: string
  docType: DocumentType
  entityTypeId: number
  entityId: string
  displayName: string
  source: string
}

export interface IdentitySourceRepository {
  listByAppId(appId: string): Promise<IdentitySource[]>
  replaceAll(
    appId: string,
    sources: IdentitySourceInput[],
  ): Promise<IdentitySource[]>
}

export interface IdentityIndexRepository {
  /** `seenAt` marca a varredura: o que ela não tocou sai em `deleteNotSeenSince`. */
  upsertMany(
    appId: string,
    entries: IdentityEntry[],
    seenAt: Date,
  ): Promise<number>
  deleteNotSeenSince(appId: string, seenAt: Date): Promise<number>
  findByDocument(appId: string, docNormalized: string): Promise<IdentityEntry[]>
  findByEntity(
    appId: string,
    entityTypeId: number,
    entityId: string,
  ): Promise<IdentityEntry[]>
  countByAppId(appId: string): Promise<number>
}
