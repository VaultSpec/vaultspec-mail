import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { simpleParser } from 'mailparser'
import { setup } from './helpers.ts'

const TOKEN = 'cloud-system-mail-token-0123456789abcdef'
const auth = { authorization: `Bearer ${TOKEN}` }
const mail = { to: 'Person@Example.com', subject: 'Move to a VaultSpec account', text: 'Your code is K7P4QX.', html: '<p>Your code is <b>K7P4QX</b>.</p>' }

describe('notices from VaultSpec Cloud', () => {
  let t: Awaited<ReturnType<typeof setup>>
  beforeAll(async () => { t = await setup({ config: { SYSTEM_MAIL_TOKEN: TOKEN } }) })
  afterAll(async () => { await t.close() })

  it('sends one email from no-reply@vaultspecmail.com through the relay', async () => {
    const res = await t.app.inject({ method: 'POST', url: '/internal/system-mail', headers: auth, payload: mail })
    expect(res.statusCode).toBe(200)
    expect(t.outbound.sent).toHaveLength(1)
    const [m] = t.outbound.sent
    expect(m.from).toBe('no-reply@vaultspecmail.com')
    expect(m.recipients).toEqual(['person@example.com'])
    const parsed = await simpleParser(m.raw)
    expect(parsed.from?.value[0]).toMatchObject({ name: 'VaultSpec', address: 'no-reply@vaultspecmail.com' })
    expect(parsed.subject).toBe('Move to a VaultSpec account')
    expect(parsed.text?.trim()).toBe('Your code is K7P4QX.')
    expect(parsed.messageId).toMatch(/@vaultspecmail\.com>$/)
  })

  it("refuses Haraka's token, no token, VaultSpec addresses and header tricks", async () => {
    const before = t.outbound.sent.length
    expect((await t.app.inject({ method: 'POST', url: '/internal/system-mail', headers: { authorization: 'Bearer test-internal-token-123' }, payload: mail })).statusCode).toBe(401)
    expect((await t.app.inject({ method: 'POST', url: '/internal/system-mail', payload: mail })).statusCode).toBe(401)
    expect((await t.app.inject({ method: 'POST', url: '/internal/system-mail', headers: auth, payload: { ...mail, to: 'alice@vaultspec.me' } })).statusCode).toBe(400)
    expect((await t.app.inject({ method: 'POST', url: '/internal/system-mail', headers: auth, payload: { ...mail, subject: 'Hi\r\nBcc: x@y.z' } })).statusCode).toBe(400)
    expect((await t.app.inject({ method: 'POST', url: '/internal/system-mail', headers: auth, payload: { ...mail, from: 'ceo@vaultspec.me' } })).statusCode).toBe(400)
    expect(t.outbound.sent.length).toBe(before)
  })

  it('says the relay failed, so Cloud can try again', async () => {
    t.outbound.fail = true
    expect((await t.app.inject({ method: 'POST', url: '/internal/system-mail', headers: auth, payload: mail })).statusCode).toBe(502)
    t.outbound.fail = false
  })
})

describe('without SYSTEM_MAIL_TOKEN', () => {
  let t: Awaited<ReturnType<typeof setup>>
  beforeAll(async () => { t = await setup() })
  afterAll(async () => { await t.close() })
  it('has no such route', async () => {
    expect((await t.app.inject({ method: 'POST', url: '/internal/system-mail', headers: auth, payload: mail })).statusCode).toBe(404)
  })
})
