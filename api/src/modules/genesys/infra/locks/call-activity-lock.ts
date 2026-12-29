import { randomUUID } from 'node:crypto'
import { redisConnection } from '@/queue/redis-connection'

const RELEASE_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`

const RENEW_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("pexpire", KEYS[1], ARGV[2])
else
  return 0
end
`

/** Renovado enquanto o dono roda: só expira se o processo morrer. */
const TTL_MS = 15_000
const WAIT_MS = 45_000
const POLL_MS = 150

/**
 * Serializa o registro de uma ligação num card: duas abas mandam o mesmo
 * disconnect no mesmo instante, e list-then-add sem trava cria duas atividades.
 * Quem espera entra depois e encontra a atividade do primeiro.
 */
export function withCallActivityLock<T>(
  key: string,
  fn: () => Promise<T>,
): Promise<T> {
  return withLock(`genesys:call-activity:${key}`, fn)
}

/**
 * Status e respostas regravam o layout inteiro da mesma atividade: sem trava,
 * um lê o registro antes do outro gravar e o card perde a mudança do outro.
 */
export function withWhatsappCardLock<T>(
  dispatchId: string,
  fn: () => Promise<T>,
): Promise<T> {
  return withLock(`genesys:wa-card:${dispatchId}`, fn)
}

async function withLock<T>(redisKey: string, fn: () => Promise<T>): Promise<T> {
  const token = randomUUID()
  const deadline = Date.now() + WAIT_MS

  for (;;) {
    const acquired = await redisConnection.set(
      redisKey,
      token,
      'PX',
      TTL_MS,
      'NX',
    )
    if (acquired === 'OK') break
    // Dono travado: seguir sem trava é melhor que perder o registro.
    if (Date.now() >= deadline) return fn()
    await new Promise(resolve => setTimeout(resolve, POLL_MS))
  }

  const timer = setInterval(() => {
    void redisConnection
      .eval(RENEW_SCRIPT, 1, redisKey, token, String(TTL_MS))
      .catch(() => undefined)
  }, TTL_MS / 3)
  timer.unref()

  try {
    return await fn()
  } finally {
    clearInterval(timer)
    await redisConnection.eval(RELEASE_SCRIPT, 1, redisKey, token)
  }
}
