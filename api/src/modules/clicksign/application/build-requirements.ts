import type {
  AddRequirementInput,
  RequirementAuth,
} from '../domain/entities/requirement'
import type { CommunicateBy } from '../domain/entities/signer'
import type { VerifySettings } from './clicksign-settings.types'

export interface RequirementSigner {
  signerId: string
  signAs: string
  communicateBy: CommunicateBy
}

// icp_brasil e registro_civil substituem o token e não combinam com outro auth:
// a Clicksign recusa a ativação (422 "...icp_brasil e adicional"), inclusive
// com handwritten, que só passa com rubrica posicionada (o app usa pages: all).
// Rubrica por página passa. Os dois juntos: vale o certificado. Testado no
// sandbox em 2026-11-30.
function certificateAuth(v: VerifySettings): RequirementAuth | null {
  if (v.icp_brasil_enabled) return 'icp_brasil'
  if (v.registro_civil_enabled) return 'registro_civil'
  return null
}

// Mínimos por signer: `agree` + `provide_evidence` (token, ou certificado/registro
// civil no lugar dele). Os demais evidence são condicionais às verify_settings.
export function buildRequirements(input: {
  documentId: string
  signers: RequirementSigner[]
  verifySettings: VerifySettings
}): AddRequirementInput[] {
  const { documentId, signers, verifySettings: v } = input
  const requirements: AddRequirementInput[] = []
  const certificate = certificateAuth(v)

  for (const signer of signers) {
    const base = { documentId, signerId: signer.signerId }

    requirements.push({ ...base, action: 'agree', role: signer.signAs })

    if (certificate) {
      requirements.push({
        ...base,
        action: 'provide_evidence',
        auth: certificate,
      })
      if (v.rubrica) {
        requirements.push({ ...base, action: 'rubricate', pages: 'all' })
      }
      continue
    }

    requirements.push({
      ...base,
      action: 'provide_evidence',
      auth: signer.communicateBy,
    })

    if (v.rubrica) {
      requirements.push({ ...base, action: 'rubricate', pages: 'all' })
    }
    if (v.official_document_enabled) {
      requirements.push({
        ...base,
        action: 'provide_evidence',
        auth: 'official_document',
      })
    }
    if (v.handwritten_enabled) {
      requirements.push({
        ...base,
        action: 'provide_evidence',
        auth: 'handwritten',
      })
    }
    if (v.selfie_enabled) {
      requirements.push({ ...base, action: 'provide_evidence', auth: 'selfie' })
    }
    // Custa R$1,50 por biometria bem-sucedida.
    if (v.facial_biometrics_enabled) {
      requirements.push({
        ...base,
        action: 'provide_evidence',
        auth: 'facial_biometrics',
      })
    }
  }

  return requirements
}
