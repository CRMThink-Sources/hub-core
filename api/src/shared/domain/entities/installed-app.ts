export type InstalledApp = {
  id: string
  domainId: string
  appCodeId: string
  spaId?: string | null
  email: string
  status: string
  installedAt: Date
  updatedAt: Date
}
