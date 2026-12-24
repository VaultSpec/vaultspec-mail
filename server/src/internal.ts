import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Deps } from './app.ts'
import { internal } from './auth.ts'
import { deliver } from './deliver.ts'
import { HttpError } from './errors.ts'
import { mailboxFor } from './roles.ts'

export function internalRoutes(app: FastifyInstance, deps: Deps) {
  const only = internal(deps.config.INTERNAL_TOKEN)

  // Haraka, at RCPT TO: accept mail for this address? 404: no such mailbox. 507: the account's storage has been full
  // past the grace period, so new mail is bounced until there's space. If Drive can't be reached, mail is taken.
  app.get('/internal/recipient', { preHandler: only }, async (request, reply) => {
    const { address } = z.object({ address: z.string().max(254) }).parse(request.query)
    const { rows } = await deps.db.query('SELECT user_id FROM address_keys WHERE address = $1 AND active', [mailboxFor(address, deps.config)])
    if (!rows[0]) return reply.code(404).send({ ok: false })
    const standing = await deps.usage?.standing(rows[0].user_id)
    if (standing && standing.mailAccepts === false) return reply.code(507).send({ ok: false, full: true })
    return reply.code(200).send({ ok: true })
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
