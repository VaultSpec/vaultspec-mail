import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { decryptSummary, unwrapMessageKey } from '../src/crypto/vsm.ts'
import { welcomeMessage } from '../src/welcome.ts'
import { bearer, newAddressKeys, setup } from './helpers.ts'

describe('welcome in the first inbox', () => {
  let t: Awaited<ReturnType<typeof setup>>
  beforeAll(async () => {
    t = await setup({ config: { WELCOME_MESSAGE: true } })
    t.cloud.add('tok-ravi', 'ravi', 2, ['vaultspecmail.com', 'vaultspec.me'])
  })
  afterAll(async () => { await t.close() })
  const messages = async () => (await t.db.query('SELECT * FROM messages ORDER BY seq')).rows

  it('lands once, encrypted to the new key, from no-reply and not marked as spoofed', async () => {
    const first = await newAddressKeys('ravi@vaultspecmail.com')
    expect((await t.app.inject({ method: 'PUT', url: '/v1/addresses/ravi@vaultspecmail.com/key', headers: bearer('tok-ravi'), payload: first.body })).statusCode).toBe(200)
    const [m, ...rest] = await messages()
    expect(rest).toHaveLength(0)
    const s = await decryptSummary(await unwrapMessageKey(first.priv.xwing, m.wrapped_keys[0], m.id), m.summary, m.id)
    expect(s.subject).toBe('Welcome to VaultSpec, ravi')
    expect(s.from?.address).toBe('no-reply@vaultspecmail.com')
    expect(s.preview).toContain('Thank you for choosing VaultSpec')
    expect(s.auth?.spoofedVaultSpec).toBe(false)
    expect(s.deliveredTo).toEqual(['ravi@vaultspecmail.com'])

    // The second address, and a replaced key: no second welcome
    const second = await newAddressKeys('ravi@vaultspec.me')
    await t.app.inject({ method: 'PUT', url: '/v1/addresses/ravi@vaultspec.me/key', headers: bearer('tok-ravi'), payload: second.body })
    const again = await newAddressKeys('ravi@vaultspecmail.com')
    await t.app.inject({ method: 'PUT', url: '/v1/addresses/ravi@vaultspecmail.com/key', headers: bearer('tok-ravi'), payload: again.body })
    expect(await messages()).toHaveLength(1)
  })

  it('names both addresses, main first, and escapes the HTML', () => {
    const m = welcomeMessage({ username: 'a<b', addresses: [
      { id: '1', address: 'x@vaultspec.me', active: true, main: false },
      { id: '2', address: 'x@vaultspecmail.com', active: true, main: true },
    ] }, 'x@vaultspecmail.com')
    expect(m.text).toContain('These addresses are yours now:\n\n  x@vaultspecmail.com\n  x@vaultspec.me')
    expect(m.html).toContain('x@vaultspecmail.com<br>x@vaultspec.me')
    expect(m.html).toContain('Hi a&lt;b,')
    expect(m.html).toContain('https://vaultspec.me/email/vaultspec-logo.png')
  })
})
