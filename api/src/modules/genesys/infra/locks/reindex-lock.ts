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

/** Curto e renovado: worker morto solta o portal em minutos, não em horas. */
const TTL_MS = 120_000

/**
 * Uma varredura por portal de cada vez. Devolve `null` sem rodar `fn` quando
 * outra varredura do mesmo app está em curso.
 */
export async function withReindexLock<T>(
  appId: string,
  fn: () => Promise<T>,
): Promise<{ value: T } | null> {
  const key = `genesys:reindex-lock:${appId}`
  const token = randomUUID()

  const acquired = await redisConnection.set(key, token, 'PX', TTL_MS, 'NX')
  if (acquired !== 'OK') return null

  const timer = setInterval(() => {
    void redisConnection
      .eval(RENEW_SCRIPT, 1, key, token, String(TTL_MS))
      .catch(() => undefined)
  }, TTL_MS / 3)
  timer.unref()

  try {
    return { value: await fn() }
  } finally {
    clearInterval(timer)
    await redisConnection.eval(RELEASE_SCRIPT, 1, key, token)
  }
}
