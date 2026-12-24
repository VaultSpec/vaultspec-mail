import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { decryptSummary, unwrapMessageKey } from '../src/crypto/vsm.ts'
import { mailboxFor, roleOf } from '../src/roles.ts'
import { bearer, newAddressKeys, setup } from './helpers.ts'

const internal = { authorization: 'Bearer test-internal-token-123' }
const raw = (to: string) => Buffer.from([
  'From: Reporter <reports@example.net>', `To: ${to}`, 'Subject: Report for vaultspecmail.com',
  'Date: Thu, 24 Dec 2026 10:00:00 +0530', 'Message-ID: <r1@example.net>', 'Content-Type: text/plain; charset=utf-8', '', 'Aggregate report attached.',
].join('\r\n')).toString('base64')

describe('which addresses are role addresses', () => {
  it('knows the five roles on both domains, as usernames are compared', () => {
    for (const a of ['postmaster@vaultspecmail.com', 'Abuse@VaultSpec.me', 'dmarc@vaultspecmail.com', 'tls-reports@vaultspec.me', 'Support@VaultSpec.me',
      'tls.reports@vaultspecmail.com', 'post_master+bounce@vaultspec.me']) expect(roleOf(a)).not.toBeNull()
    for (const a of ['postmaster@example.com', 'postmasters@vaultspecmail.com', 'alice@vaultspecmail.com', 'admin@vaultspec.me']) expect(roleOf(a)).toBeNull()
    expect(mailboxFor('Abuse@VaultSpec.me', { ROLE_MAILBOX: 'ops@vaultspecmail.com' })).toBe('ops@vaultspecmail.com')
    expect(mailboxFor('Alice@VaultSpec.me', { ROLE_MAILBOX: 'ops@vaultspecmail.com' })).toBe('alice@vaultspec.me')
    expect(mailboxFor('abuse@vaultspec.me', { ROLE_MAILBOX: undefined })).toBe('abuse@vaultspec.me')
  })
})

describe('with ROLE_MAILBOX set', () => {
  let t: Awaited<ReturnType<typeof setup>>
  beforeAll(async () => { t = await setup({ config: { ROLE_MAILBOX: 'ops@vaultspecmail.com' } }) })
  afterAll(async () => { await t.close() })

  it('takes mail for every role address and delivers it, encrypted, to that mailbox', async () => {
    t.cloud.add('tok-ops', 'ops')
    const k = await newAddressKeys('ops@vaultspecmail.com')
    expect((await t.app.inject({ method: 'PUT', url: '/v1/addresses/ops@vaultspecmail.com/key', headers: bearer('tok-ops'), payload: k.body })).statusCode).toBe(200)

    for (const a of ['postmaster@vaultspecmail.com', 'abuse@vaultspec.me', 'dmarc@vaultspecmail.com', 'tls-reports@vaultspec.me', 'support@vaultspec.me']) {
      expect((await t.app.inject({ url: `/internal/recipient?address=${encodeURIComponent(a)}`, headers: internal })).statusCode).toBe(200)
    }
    expect((await t.app.inject({ url: '/internal/recipient?address=nobody@vaultspecmail.com', headers: internal })).statusCode).toBe(404)

    const res = await t.app.inject({ method: 'POST', url: '/internal/deliver', headers: internal, payload: {
      mailFrom: 'reports@example.net', recipients: ['dmarc@vaultspecmail.com', 'postmaster@vaultspec.me'],
      spam: { score: 0, action: 'no action' }, raw: raw('dmarc@vaultspecmail.com, postmaster@vaultspec.me'),
    } })
    expect(res.json()).toEqual({ delivered: 1 })
    const { rows } = await t.db.query('SELECT * FROM messages')
    expect(rows).toHaveLength(1)
    const key = (await t.db.query('SELECT id FROM address_keys')).rows[0]
    const mk = await unwrapMessageKey(k.priv.xwing, rows[0].wrapped_keys.find((w: { keyId: string }) => w.keyId === key.id), rows[0].id)
    expect((await decryptSummary(mk, rows[0].summary, rows[0].id)).subject).toBe('Report for vaultspecmail.com')
  })
})

describe('without ROLE_MAILBOX', () => {
  let t: Awaited<ReturnType<typeof setup>>
  beforeAll(async () => { t = await setup() })
  afterAll(async () => { await t.close() })

  it('refuses role addresses like any address without a mailbox', async () => {
    expect((await t.app.inject({ url: '/internal/recipient?address=postmaster@vaultspecmail.com', headers: internal })).statusCode).toBe(404)
  })
})
