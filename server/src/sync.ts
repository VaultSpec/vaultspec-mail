import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Deps } from './app.ts'
import { signedIn } from './auth.ts'
import { HttpError } from './errors.ts'

const b64url = z.string().regex(/^[A-Za-z0-9_-]+$/)
const envelope = z.object({ v: z.literal(1), n: b64url.max(64), c: b64url.max(16384) }).strict()
const settingsEnvelope = z.object({ v: z.literal(1), n: b64url.max(64), c: b64url.max(1_000_000) }).strict()
const idParam = z.object({ id: z.uuid() })
const BUMP = "nextval(pg_get_serial_sequence('messages', 'seq'))"

type Row = { id: string; seq: string; received_at: Date; size: number; wrapped_keys: unknown; summary: unknown; state: unknown; deleted_at: Date | null; kind: string; sent_from: string | null }

const view = (r: Row) => r.deleted_at
  ? { id: r.id, seq: Number(r.seq), deleted: true }
  : { id: r.id, seq: Number(r.seq), receivedAt: r.received_at, size: r.size, wrappedKeys: r.wrapped_keys, summary: r.summary, state: r.state, kind: r.kind, sentFrom: r.sent_from, deleted: false }

export function syncRoutes(app: FastifyInstance, deps: Deps) {
  const auth = signedIn(deps.cloud)

  // Everything that changed after `after` (new, state changed, deleted), oldest first. Start with after=0.
  app.get('/v1/messages', { preHandler: auth }, async (request) => {
    const q = z.object({ after: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(500).default(100) }).parse(request.query)
    const { rows } = await deps.db.query<Row>(
      `SELECT id, seq, received_at, size, wrapped_keys, summary, state, deleted_at, kind, sent_from FROM messages
       WHERE user_id = $1 AND seq > $2 ORDER BY seq LIMIT $3`,
      [request.account!.id, q.after, q.limit + 1],
    )
    const page = rows.slice(0, q.limit)
    return { messages: page.map(view), cursor: page.length ? Number(page[page.length - 1].seq) : q.after, more: rows.length > q.limit }
  })

  // The encrypted message itself
  app.get('/v1/messages/:id/body', { preHandler: auth }, async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const { rows } = await deps.db.query('SELECT body_key FROM messages WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL', [id, request.account!.id])
    if (!rows.length) throw new HttpError(404, 'not_found', 'Message not found.')
    const blob = await deps.storage.get(rows[0].body_key)
    return reply.type('application/octet-stream').header('cache-control', 'private, no-store').send(Buffer.from(blob))
  })

  // Read, section, starred…: sealed on the device with the message key
  app.put('/v1/messages/:id/state', { preHandler: auth }, async (request) => {
    const { id } = idParam.parse(request.params)
    const { state } = z.object({ state: envelope }).strict().parse(request.body)
    const { rows } = await deps.db.query(
      `UPDATE messages SET state = $3, seq = ${BUMP} WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL RETURNING seq`,
      [id, request.account!.id, state],
    )
    if (!rows.length) throw new HttpError(404, 'not_found', 'Message not found.')
    return { seq: Number(rows[0].seq) }
  })

  // Deleting for good: the encrypted body goes, a tombstone stays so other devices drop it too
  app.delete('/v1/messages/:id', { preHandler: auth }, async (request) => {
    const { id } = idParam.parse(request.params)
    const { rows } = await deps.db.query(
      `UPDATE messages SET deleted_at = now(), state = NULL, summary = '{}', wrapped_keys = '[]', seq = ${BUMP}
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL RETURNING body_key, seq`,
      [id, request.account!.id],
    )
    if (!rows.length) throw new HttpError(404, 'not_found', 'Message not found.')
    await deps.storage.delete(rows[0].body_key)
    deps.usage?.changed(request.account!.id)
    return { seq: Number(rows[0].seq) }
  })

  app.get('/v1/settings', { preHandler: auth }, async (request) => {
    const { rows } = await deps.db.query('SELECT settings, version FROM mail_settings WHERE user_id = $1', [request.account!.id])
    return rows.length ? { settings: rows[0].settings, version: rows[0].version } : { settings: null, version: 0 }
  })

  // Save settings made from `version`. 409 if another device saved since: fetch, merge, try again.
  app.put('/v1/settings', { preHandler: auth }, async (request, reply) => {
    const body = z.object({ settings: settingsEnvelope, version: z.number().int().min(0) }).strict().parse(request.body)
    const userId = request.account!.id
    const { rowCount } = body.version === 0
      ? await deps.db.query('INSERT INTO mail_settings (user_id, settings, version) VALUES ($1, $2, 1) ON CONFLICT DO NOTHING', [userId, body.settings])
      : await deps.db.query('UPDATE mail_settings SET settings = $2, version = version + 1, updated_at = now() WHERE user_id = $1 AND version = $3', [userId, body.settings, body.version])
    if (!rowCount) return reply.code(409).send({ error: 'settings_changed', message: 'Your settings changed on another device.' })
    return { version: body.version + 1 }
  })
}
