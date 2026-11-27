import { Credential } from '../../entities/credential'

export interface ListExpiredCredentialsRepository {
  // `maxRefreshAttempts` exclui quem já esgotou as tentativas consecutivas —
  // dono do número é o chamador (o use case), igual `buffer` já era.
  // `excludedAppCodeIds`: apps cujo token é renovado pelo platform.
  listExpired(
    buffer: Date,
    maxRefreshAttempts: number,
    excludedAppCodeIds?: string[],
  ): Promise<Credential[]>
}
