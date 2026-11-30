import type IORedis from 'ioredis'
import type { CampaignBatchStore } from '@/modules/thinkzap/application/resolve-campaign-batch'

/**
 * Lê a chave e, se existe, renova o prazo e devolve o valor; senão grava o candidato
 * com prazo. Um único script, porque `GET` seguido de `SET` deixaria aberta a janela em
 * que duas chamadas simultâneas gravam ids diferentes — e a rajada de uma campanha
 * chega justamente assim. É o equivalente atômico de `SET NX EX` + `GET` + `EXPIRE`.
 */
const CLAIM_OR_RENEW = `
local current = redis.call("get", KEYS[1])
if current then
  redis.call("expire", KEYS[1], ARGV[2])
  return current
end
redis.call("set", KEYS[1], ARGV[1], "EX", ARGV[2])
return ARGV[1]
`

export class RedisCampaignBatchStore implements CampaignBatchStore {
  constructor(private readonly redis: IORedis) {}

  async claim(
    key: string,
    candidateId: string,
    ttlSeconds: number,
  ): Promise<string> {
    const result = await this.redis.eval(
      CLAIM_OR_RENEW,
      1,
      key,
      candidateId,
      String(ttlSeconds),
    )

    if (typeof result !== 'string' || result === '') {
      throw new Error('Resposta inesperada do Redis ao reivindicar o lote')
    }
    return result
  }
}
