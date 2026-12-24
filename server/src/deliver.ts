import { randomUUID } from 'node:crypto'
import type { Deps } from './app.ts'
import { encryptBody, encryptSummary, wrapMessageKey } from './crypto/vsm.ts'
import type { Summary, WrappedMessageKey } from './crypto/vsm.ts'
import { random, unb64 } from './crypto/vsp.ts'
import { summarize } from './summary.ts'
import { mailboxFor } from './roles.ts'

export interface Inbound {
  recipients: string[]
  raw: Buffer
  spam: Summary['spam']
  /** rspamd symbol names (SPF, DKIM, DMARC results among them) */
  symbols?: string[]
}

/**
 * Encrypts an arriving message to each recipient's keys and stores it. One copy per account: if two of someone's
 * addresses are both recipients, they get one message wrapped to both keys. The plaintext only lives in memory here.
 * Returns the stored message ids; recipients with no active key (removed since RCPT) are skipped.
 */
export async function deliver(deps: Deps, inbound: Inbound): Promise<string[]> {
  // Role addresses (postmaster@ and the rest) land in ROLE_MAILBOX; the message's own To still says what it was sent to
  const addresses = [...new Set(inbound.recipients.map((r) => mailboxFor(r, deps.config)))]
  const { rows } = await deps.db.query(
    'SELECT id, user_id, address, public_keys FROM address_keys WHERE address = ANY($1) AND active',
    [addresses],
  )
  const byUser = new Map<string, typeof rows>()
  for (const r of rows) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r])

  const stored: string[] = []
  for (const [userId, keys] of byUser) {
    const messageId = randomUUID()
    const messageKey = random(32)
    const deliveredTo = keys.map((k) => k.address as string)
    const wrapped: WrappedMessageKey[] = []
    for (const k of keys) wrapped.push(await wrapMessageKey(unb64(k.public_keys.xwing), messageKey, messageId, k.id))
    const plain = await summarize(inbound.raw, inbound.spam, deliveredTo, inbound.symbols ?? [])
    // Pretending to be a VaultSpec address: always treated as spam, whatever the score
    if (plain.auth?.spoofedVaultSpec) plain.spam = { ...plain.spam, action: 'reject' }
    const summary = await encryptSummary(messageKey, plain, messageId)
    const body = await encryptBody(messageKey, inbound.raw, messageId)
    messageKey.fill(0)

    const bodyKey = `messages/${userId}/${messageId}`
    await deps.storage.put(bodyKey, body)
    await deps.db.query(
      `INSERT INTO messages (id, user_id, size, body_key, wrapped_keys, summary) VALUES ($1, $2, $3, $4, $5, $6)`,
      [messageId, userId, body.length, bodyKey, JSON.stringify(wrapped), summary],
    )
    stored.push(messageId)
    deps.usage?.changed(userId)
  }
  return stored
}
