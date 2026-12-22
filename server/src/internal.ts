import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Deps } from './app.ts'
import { internal } from './auth.ts'
import { deliver } from './deliver.ts'
import { HttpError } from './errors.ts'

export function internalRoutes(app: FastifyInstance, deps: Deps) {
  const only = internal(deps.config.INTERNAL_TOKEN)

  // Haraka, at RCPT TO: accept mail for this address?
  app.get('/internal/recipient', { preHandler: only }, async (request, reply) => {
    const { address } = z.object({ address: z.string().max(254) }).parse(request.query)
    const { rowCount } = await deps.db.query('SELECT 1 FROM address_keys WHERE address = $1 AND active', [address.trim().toLowerCase()])
    return reply.code(rowCount ? 200 : 404).send({ ok: Boolean(rowCount) })
  })

  // Haraka, after DATA: encrypt and store. Any failure is a 5xx, and Haraka tells the sender to try again later.
  app.post('/internal/deliver', { preHandler: only }, async (request) => {
    const body = z.object({
      mailFrom: z.string().max(320),
      recipients: z.array(z.string().max(254)).min(1).max(100),
      remoteIp: z.string().max(64).optional(),
      spam: z.object({ score: z.number().nullable(), action: z.string().max(40).nullable(), symbols: z.array(z.string().max(80)).max(500).optional() }),
      raw: z.string(),
    }).parse(request.body)
    const raw = Buffer.from(body.raw, 'base64')
    if (raw.length > deps.config.MAX_MESSAGE_BYTES) throw new HttpError(413, 'too_big', 'Message too big.')
    const ids = await deliver(deps, { recipients: body.recipients, raw, spam: { score: body.spam.score, action: body.spam.action }, symbols: body.spam.symbols })
    return { delivered: ids.length }
  })
}
