import type { FastifyInstance } from 'fastify'
import { simpleParser } from 'mailparser'
import { z } from 'zod'
import type { Deps } from './app.ts'
import { bearer, signedIn } from './auth.ts'
import { HttpError } from './errors.ts'

const b64url = z.string().regex(/^[A-Za-z0-9_-]+$/)
const envelope = z.object({ v: z.literal(1), n: b64url.max(64), c: b64url.max(64 * 1024) }).strict()
const wrapped = z.object({ v: z.literal(1), keyId: z.uuid(), kem: b64url.max(2048), n: b64url.max(64), c: b64url.max(256) }).strict()
const VAULTSPEC = ['vaultspecmail.com', 'vaultspec.me']
const domainOf = (a: string) => a.slice(a.lastIndexOf('@') + 1).toLowerCase()

const copy = z.object({
  id: z.uuid(),
  kind: z.enum(['inbox', 'sent']),       // drafts have their own route
  wrappedKeys: z.array(wrapped).min(1).max(4),
  summary: envelope,
  body: z.string(),                // base64 of the encrypted body blob
  state: envelope.nullable(),
}).strict()

const sendBody = z.object({
  /** The draft this was written in: deleted once it's sent */
  draftId: z.uuid().nullable().optional(),
  from: z.string().max(254).transform((s) => s.toLowerCase()),
  // Outside recipients: the message as sent, read here only to hand it to the relay
  outside: z.object({ recipients: z.array(z.email().max(254)).min(1).max(50), raw: z.string() }).strict().nullable(),
  // Already encrypted on the device: one per VaultSpec recipient, and the sender's own Sent copy
  copies: z.array(copy).min(1).max(51),
}).strict()

// One message can carry a copy per VaultSpec recipient, each the full encrypted message
const SEND_BODY_LIMIT = 128 * 1024 * 1024

export function sendRoutes(app: FastifyInstance, deps: Deps) {
  const auth = signedIn(deps.cloud)

  // Save a draft (encrypted to your own keys). Same id on every save: the newest replaces the last.
  app.put('/v1/drafts/:id', { preHandler: auth, bodyLimit: Math.ceil(deps.config.MAX_MESSAGE_BYTES * 1.4) + 65536 }, async (request) => {
    const { id } = z.object({ id: z.uuid() }).parse(request.params)
    const c = copy.omit({ id: true, kind: true }).extend({ state: envelope }).parse(request.body)
    const userId = request.account!.id
    const { rows: keys } = await deps.db.query('SELECT id FROM address_keys WHERE id = ANY($1) AND user_id = $2', [c.wrappedKeys.map((w) => w.keyId), userId])
    if (keys.length !== new Set(c.wrappedKeys.map((w) => w.keyId)).size) throw new HttpError(400, 'bad_copies', 'Drafts are encrypted to your own keys.')
    const blob = Buffer.from(c.body, 'base64')
    if (blob.length > deps.config.MAX_MESSAGE_BYTES + 1024) throw new HttpError(413, 'too_big', 'Draft too big.')
    const { rows: existing } = await deps.db.query('SELECT user_id, kind, deleted_at FROM messages WHERE id = $1', [id])
    if (existing.length && (existing[0].user_id !== userId || existing[0].kind !== 'draft' || existing[0].deleted_at)) throw new HttpError(409, 'not_a_draft', 'That isn’t one of your drafts.')
    const bodyKey = `messages/${userId}/${id}`
    await deps.storage.put(bodyKey, blob)
    const { rows } = await deps.db.query(
      `INSERT INTO messages (id, user_id, size, body_key, wrapped_keys, summary, state, kind)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'draft')
       ON CONFLICT (id) DO UPDATE SET size = EXCLUDED.size, wrapped_keys = EXCLUDED.wrapped_keys, summary = EXCLUDED.summary,
         state = EXCLUDED.state, received_at = now(), seq = nextval(pg_get_serial_sequence('messages', 'seq'))
       RETURNING seq`,
      [id, userId, blob.length, bodyKey, JSON.stringify(c.wrappedKeys), c.summary, c.state],
    )
    deps.usage?.changed(userId)
    return { id, seq: Number(rows[0].seq) }
  })

  app.post('/v1/send', { preHandler: auth, bodyLimit: SEND_BODY_LIMIT }, async (request) => {
    const body = sendBody.parse(request.body)
    let account = request.account!
    let mine = account.addresses.find((a) => a.address === body.from && a.active)
    // An alias added a moment ago isn't in the cached account yet: ask Cloud once more before refusing
    if (!mine) {
      account = await deps.cloud.account(bearer(request)!, request.ip, { fresh: true })
      request.account = account
      mine = account.addresses.find((a) => a.address === body.from && a.active)
    }
    if (!mine) throw new HttpError(403, 'not_your_address', 'You can only send from your own addresses.')

    const sent = body.copies.filter((c) => c.kind === 'sent')
    if (sent.length !== 1) throw new HttpError(400, 'bad_copies', 'Exactly one Sent copy is needed.')
    if (body.copies.some((c) => c.kind === 'inbox' && c.state)) throw new HttpError(400, 'bad_copies', 'Recipients set their own state.')

    const { rows: [{ n }] } = await deps.db.query(
      "SELECT count(*)::int AS n FROM messages WHERE user_id = $1 AND kind = 'sent' AND received_at > now() - interval '1 day'", [account.id])
    if (n >= deps.config.SENDS_PER_DAY) throw new HttpError(429, 'send_limit', 'You’ve reached today’s sending limit.')

    // Who each copy is for, from the keys it's wrapped to. Every key in a copy must be one account's, and active.
    const keyIds = [...new Set(body.copies.flatMap((c) => c.wrappedKeys.map((w) => w.keyId)))]
    const { rows: keys } = await deps.db.query('SELECT id, user_id, address FROM address_keys WHERE id = ANY($1) AND active', [keyIds])
    const keyOwner = new Map(keys.map((k) => [k.id as string, k]))
    const plan = body.copies.map((c) => {
      const owners = new Set(c.wrappedKeys.map((w) => keyOwner.get(w.keyId)?.user_id))
      if (owners.size !== 1 || owners.has(undefined)) throw new HttpError(409, 'stale_key', 'A recipient’s key changed. Try again.')
      const userId = [...owners][0] as string
      if (c.kind === 'sent' && userId !== account.id) throw new HttpError(400, 'bad_copies', 'The Sent copy must be yours.')
      const blob = Buffer.from(c.body, 'base64')
      if (blob.length > deps.config.MAX_MESSAGE_BYTES + 1024) throw new HttpError(413, 'too_big', 'Message too big.')
      return { c, userId, blob }
    })

    // Outside mail first: if the relay refuses it, nothing is stored and the device keeps the draft
    if (body.outside) {
      if (body.outside.recipients.some((r) => VAULTSPEC.includes(domainOf(r)))) throw new HttpError(400, 'internal_outside', 'VaultSpec addresses get encrypted copies, not outside mail.')
      const raw = Buffer.from(body.outside.raw, 'base64')
      if (raw.length > deps.config.MAX_MESSAGE_BYTES) throw new HttpError(413, 'too_big', 'Message too big.')
      const parsed = await simpleParser(raw, { skipHtmlToText: true, skipTextToHtml: true, skipImageLinks: true })
      const fromHeader = (Array.isArray(parsed.from) ? parsed.from[0] : parsed.from)?.value[0]?.address?.toLowerCase()
      if (fromHeader !== body.from) throw new HttpError(400, 'from_mismatch', 'The message’s From must be the address you send from.')
      if (parsed.headers.has('bcc')) throw new HttpError(400, 'bcc_header', 'Bcc recipients go in the envelope only.')
      try { await deps.outbound.send({ from: body.from, recipients: body.outside.recipients, raw }) }
      catch (e) { request.log.warn({ err: e }, 'relay refused'); throw new HttpError(502, 'relay_failed', 'Couldn’t send to outside addresses right now. Your message is still in Drafts.') }
    }

    for (const { c, userId, blob } of plan) {
      const bodyKey = `messages/${userId}/${c.id}`
      await deps.storage.put(bodyKey, blob)
      await deps.db.query(
        `INSERT INTO messages (id, user_id, size, body_key, wrapped_keys, summary, state, kind, sent_from)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [c.id, userId, blob.length, bodyKey, JSON.stringify(c.wrappedKeys), c.summary, c.state, c.kind, body.from],
      )
    }
    if (body.draftId) {
      const { rows } = await deps.db.query(
        `UPDATE messages SET deleted_at = now(), state = NULL, summary = '{}', wrapped_keys = '[]', seq = nextval(pg_get_serial_sequence('messages', 'seq'))
         WHERE id = $1 AND user_id = $2 AND kind = 'draft' AND deleted_at IS NULL RETURNING body_key`, [body.draftId, account.id])
      if (rows.length) await deps.storage.delete(rows[0].body_key)
    }
    for (const userId of new Set([account.id, ...plan.map((p) => p.userId)])) deps.usage?.changed(userId)
    return { sent: true, copies: plan.length }
  })
}
