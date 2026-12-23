import Fastify from 'fastify'
import { ZodError } from 'zod'
import type { CloudAccounts } from './cloud.ts'
import { HttpError } from './errors.ts'
import { internalRoutes } from './internal.ts'
import { keyRoutes } from './keys.ts'
import { syncRoutes } from './sync.ts'
import { sendRoutes } from './send.ts'
import type { Outbound } from './outbound.ts'
import type { Config } from './config.ts'
import type { Db } from './db.ts'
import type { Storage } from './storage.ts'
import type { UsageReporter } from './usage.ts'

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
  return app
}
