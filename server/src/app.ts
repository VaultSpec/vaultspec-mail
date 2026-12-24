import Fastify from 'fastify'
import { ZodError } from 'zod'
import type { CloudAccounts } from './cloud.ts'
import { HttpError } from './errors.ts'
import { signedIn } from './auth.ts'
import { internalRoutes } from './internal.ts'
import { keyRoutes } from './keys.ts'
import { syncRoutes } from './sync.ts'
import { sendRoutes } from './send.ts'
import { systemMailRoutes } from './system.ts'
import type { Outbound } from './outbound.ts'
import type { Config } from './config.ts'
import type { Db } from './db.ts'
import type { Storage } from './storage.ts'
import { mailBytes, type UsageReporter } from './usage.ts'

export interface Deps { config: Config; db: Db; storage: Storage; cloud: CloudAccounts
  outbound: Outbound
  /** Reports storage to Drive when an account's mail changes (optional: tests and setups without Drive) */
  usage?: UsageReporter }

export function buildApp(deps: Deps) {
  // trustProxy: only Caddy on the same host reaches the API, and it sets X-Forwarded-For
  const app = Fastify({ logger: { level: deps.config.LOG_LEVEL }, trustProxy: true, bodyLimit: Math.ceil(deps.config.MAX_MESSAGE_BYTES * 1.4) + 65536 })

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) return reply.code(error.status).send({ error: error.code, message: error.message })
    if (error instanceof ZodError) return reply.code(400).send({ error: 'invalid_request', message: 'Check the request and try again.' })
    const status = (error as { statusCode?: number }).statusCode
    if (status && status < 500) return reply.code(status).send({ error: 'invalid_request', message: (error as Error).message })
    request.log.error({ err: error }, 'request failed')
    return reply.code(500).send({ error: 'server_error', message: 'Something went wrong. Try again.' })
  })

  app.get('/health', async (_req, reply) => {
    try {
      await deps.db.query('SELECT 1')
      await deps.storage.ping()
      return { ok: true }
    } catch {
      return reply.code(503).send({ ok: false })
    }
  })

  keyRoutes(app, deps)
  syncRoutes(app, deps)
  sendRoutes(app, deps)
  internalRoutes(app, deps)
  systemMailRoutes(app, deps)

  // The account's storage, shared with Drive: Drive keeps the number, so the Mail app reads it through here
  app.get('/v1/storage', { preHandler: signedIn(deps.cloud) }, async (request, reply) => {
    const userId = request.account!.id
    const s = await deps.usage?.standing(userId, 10_000)
    if (!s) return reply.code(503).send({ error: 'storage_unknown', message: "Storage can't be checked right now." })
    // Drive may not have heard the latest (mail from before reporting began): count it here, and tell Drive
    const mail = await mailBytes(deps.db, userId)
    if (mail !== s.mail) deps.usage!.changed(userId)
    const { limit, drive, plan, fullSince, mailBouncesFrom } = s
    return { used: s.used - s.mail + mail, limit, drive, mail, plan, fullSince, mailBouncesFrom }
  })
  return app
}
