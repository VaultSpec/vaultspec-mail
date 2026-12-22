import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { decryptBody, decryptSummary, unwrapMessageKey } from '../src/crypto/vsm.ts'
import { fromUtf8 } from '../src/crypto/vsp.ts'
import { bearer, newAddressKeys, setup } from './helpers.ts'

let t: Awaited<ReturnType<typeof setup>>
beforeAll(async () => { t = await setup() })
afterAll(async () => { await t.close() })

const internal = { authorization: 'Bearer test-internal-token-123' }
const RAW = [
  'From: "Ravi Kumar" <ravi@example.com>',
  'To: Alice <alice@vaultspecmail.com>, alice@vaultspec.me',
  'Subject: Quarterly numbers',
  'Date: Tue, 22 Dec 2026 10:00:00 +0530',
  'Message-ID: <q4@example.com>',
  'List-Unsubscribe: <mailto:unsub@example.com>,',
  ' <https://example.com/unsub>',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'Hi Alice, the Q4 numbers are attached. The secret word is ultramarine.',
].join('\r\n')

describe('receiving', () => {
  it('stores only ciphertext that the recipient can open, one copy per account for two of its addresses', async () => {
    t.cloud.add('tok-alice', 'alice', 2, ['vaultspecmail.com', 'vaultspec.me'])
    const main = await newAddressKeys('alice@vaultspecmail.com')
    const alias = await newAddressKeys('alice@vaultspec.me')
    for (const [addr, k] of [['alice@vaultspecmail.com', main], ['alice@vaultspec.me', alias]] as const) {
      expect((await t.app.inject({ method: 'PUT', url: `/v1/addresses/${addr}/key`, headers: bearer('tok-alice'), payload: k.body })).statusCode).toBe(200)
    }

    const res = await t.app.inject({ method: 'POST', url: '/internal/deliver', headers: internal, payload: {
      mailFrom: 'ravi@example.com', recipients: ['alice@vaultspecmail.com', 'Alice@VaultSpec.me'],
      spam: { score: 1.2, action: 'no action' }, raw: Buffer.from(RAW).toString('base64'),
    } })
    expect(res.json()).toEqual({ delivered: 1 })

    const { rows } = await t.db.query('SELECT * FROM messages')
    expect(rows).toHaveLength(1)
    const m = rows[0]
    // Nothing readable at rest
    const stored = JSON.stringify(m) + Buffer.from(await t.storage.get(m.body_key)).toString('latin1')
    for (const secret of ['ultramarine', 'Quarterly', 'ravi@example.com', 'Ravi']) expect(stored).not.toContain(secret)

    // Either address key opens it
    for (const k of [main, alias]) {
      const keyIds = (await t.db.query('SELECT id, address FROM address_keys')).rows
      const mine = keyIds.find((r) => r.address === (k === main ? 'alice@vaultspecmail.com' : 'alice@vaultspec.me'))!
      const wrap = m.wrapped_keys.find((x: { keyId: string }) => x.keyId === mine.id)
      expect(wrap).toBeTruthy()
      const mk = await unwrapMessageKey(k.priv.xwing, wrap, m.id)
      const summary = await decryptSummary(mk, m.summary, m.id)
      expect(summary.subject).toBe('Quarterly numbers')
      expect(summary.from).toEqual({ name: 'Ravi Kumar', address: 'ravi@example.com' })
      expect(summary.preview).toContain('ultramarine')
      expect(summary.spam).toEqual({ score: 1.2, action: 'no action' })
      expect(summary.deliveredTo.sort()).toEqual(['alice@vaultspec.me', 'alice@vaultspecmail.com'])
      expect(summary.messageId).toBe('<q4@example.com>')
      expect(summary.listUnsubscribe).toBe('<mailto:unsub@example.com>, <https://example.com/unsub>')
      const raw = fromUtf8(await decryptBody(mk, await t.storage.get(m.body_key), m.id))
      expect(raw).toBe(RAW)
    }
  })

  it('skips recipients without a key and keeps accounts apart', async () => {
    t.cloud.add('tok-bob', 'bob')
    const bob = await newAddressKeys('bob@vaultspecmail.com')
    await t.app.inject({ method: 'PUT', url: '/v1/addresses/bob@vaultspecmail.com/key', headers: bearer('tok-bob'), payload: bob.body })
    const res = await t.app.inject({ method: 'POST', url: '/internal/deliver', headers: internal, payload: {
      mailFrom: 'x@example.com', recipients: ['bob@vaultspecmail.com', 'alice@vaultspecmail.com', 'nobody@vaultspecmail.com'],
      spam: { score: null, action: null }, raw: Buffer.from('Subject: both\r\n\r\nhello').toString('base64'),
    } })
    expect(res.json()).toEqual({ delivered: 2 })
    const { rows } = await t.db.query("SELECT user_id, wrapped_keys FROM messages ORDER BY seq DESC LIMIT 2")
    expect(new Set(rows.map((r) => r.user_id)).size).toBe(2)
    for (const r of rows) expect(r.wrapped_keys).toHaveLength(1)
  })
})
