import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { mailBytes } from '../src/usage.ts'
import { bearer, newAddressKeys, setup } from './helpers.ts'

// A stand-in for Drive's internal usage endpoint: records what Mail reports, and answers with a standing a test sets
const reports: { path: string; auth?: string; bytes: number }[] = []
let standing: Record<string, unknown> | null = null
const drive = createServer((req, res) => {
  if (req.method === 'GET') {
    if (!standing) return res.writeHead(500).end()
    return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(standing))
  }
  let body = ''
  req.on('data', (c) => { body += c })
  req.on('end', () => { reports.push({ path: req.url!, auth: req.headers.authorization, bytes: JSON.parse(body).bytes }); res.writeHead(200).end('{}') })
})

let t: Awaited<ReturnType<typeof setup>>
beforeAll(async () => {
  await new Promise<void>((r) => drive.listen(0, '127.0.0.1', r))
  t = await setup({ driveUrl: `http://127.0.0.1:${(drive.address() as AddressInfo).port}` })
})
afterAll(async () => { await t.close(); drive.close() })

const settle = async (n: number) => { for (let i = 0; i < 50 && reports.length < n; i++) await new Promise((r) => setTimeout(r, 20)) }

it('reports what Mail stores for an account to Drive, after mail arrives and after it is deleted for good', async () => {
  const account = t.cloud.add('tok-usage', 'usage')
  const k = await newAddressKeys('usage@vaultspecmail.com')
  await t.app.inject({ method: 'PUT', url: '/v1/addresses/usage@vaultspecmail.com/key', headers: bearer('tok-usage'), payload: k.body })
  const raw = 'From: a@example.com\r\nTo: usage@vaultspecmail.com\r\nSubject: hi\r\n\r\n' + 'x'.repeat(50_000)
  await t.app.inject({ method: 'POST', url: '/internal/deliver', headers: { authorization: 'Bearer test-internal-token-123' }, payload: {
    mailFrom: 'a@example.com', recipients: ['usage@vaultspecmail.com'], spam: { score: 0, action: 'no action' }, raw: Buffer.from(raw).toString('base64'),
  } })
  await settle(1)
  const stored = await mailBytes(t.db, account.id)
  expect(stored).toBeGreaterThan(50_000)
  expect(reports[0]).toEqual({ path: `/internal/usage/${account.id}/mail`, auth: 'Bearer drive-test-internal-token', bytes: stored })

  const { rows } = await t.db.query('SELECT id FROM messages WHERE user_id = $1', [account.id])
  await t.app.inject({ method: 'DELETE', url: `/v1/messages/${rows[0].id}`, headers: bearer('tok-usage') })
  await settle(2)
  expect(reports[1].bytes).toBe(0)
})

it('bounces new mail once Drive says the pool has been full past the grace period, and takes it again after', async () => {
  const account = t.cloud.add('tok-full', 'full')
  const k = await newAddressKeys('full@vaultspecmail.com')
  await t.app.inject({ method: 'PUT', url: '/v1/addresses/full@vaultspecmail.com/key', headers: bearer('tok-full'), payload: k.body })
  const rcpt = () => t.app.inject({ method: 'GET', url: '/internal/recipient?address=full@vaultspecmail.com', headers: { authorization: 'Bearer test-internal-token-123' } })
  const base = { used: 6e9, limit: 5e9, drive: 1e9, mail: 5e9, plan: 'free', fullSince: new Date().toISOString(), mailBouncesFrom: new Date(Date.now() + 14 * 864e5).toISOString() }

  standing = null   // Drive can't answer: mail is still taken
  expect((await rcpt()).statusCode).toBe(200)
  standing = { ...base, mailAccepts: true }   // full, but in the grace period
  t.usage!['standings'].clear()
  expect((await rcpt()).statusCode).toBe(200)
  standing = { ...base, mailAccepts: false }
  t.usage!['standings'].clear()
  expect((await rcpt()).statusCode).toBe(507)
  expect((await t.app.inject({ method: 'GET', url: '/internal/recipient?address=nobody@vaultspecmail.com', headers: { authorization: 'Bearer test-internal-token-123' } })).statusCode).toBe(404)

  // The Mail app's storage numbers come from Drive too
  const s = await t.app.inject({ method: 'GET', url: '/v1/storage', headers: bearer('tok-full') })
  // Mail counts its own share (none stored here), in case Drive hasn't heard yet
  expect(s.json()).toMatchObject({ used: 1e9, mail: 0, drive: 1e9, limit: 5e9, plan: 'free' })
  expect(s.json().mailAccepts).toBeUndefined()

  standing = { ...base, used: 1e9, mail: 0, fullSince: null, mailBouncesFrom: null, mailAccepts: true }
  t.usage!['standings'].clear()
  expect((await rcpt()).statusCode).toBe(200)
  expect(account.id).toBeTruthy()
})
