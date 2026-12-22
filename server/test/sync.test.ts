import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AAD, decryptBody, unwrapMessageKey } from '../src/crypto/vsm.ts'
import { fromUtf8, open, seal, utf8 } from '../src/crypto/vsp.ts'
import { bearer, newAddressKeys, setup } from './helpers.ts'

let t: Awaited<ReturnType<typeof setup>>
beforeAll(async () => { t = await setup() })
afterAll(async () => { await t.close() })

const internal = { authorization: 'Bearer test-internal-token-123' }
const send = (to: string, subject: string) => t.app.inject({ method: 'POST', url: '/internal/deliver', headers: internal, payload: {
  mailFrom: 'x@example.com', recipients: [to], spam: { score: 0, action: 'no action' },
  raw: Buffer.from(`Subject: ${subject}\r\n\r\nbody of ${subject}`).toString('base64'),
} })

async function user(token: string, name: string) {
  t.cloud.add(token, name)
  const k = await newAddressKeys(`${name}@vaultspecmail.com`)
  await t.app.inject({ method: 'PUT', url: `/v1/addresses/${name}@vaultspecmail.com/key`, headers: bearer(token), payload: k.body })
  return k
}

describe('sync', () => {
  it('pages through new mail with a cursor and never shows anyone else theirs', async () => {
    const alice = await user('tok-a', 'alice')
    await user('tok-b', 'bob')
    for (let i = 0; i < 5; i++) await send('alice@vaultspecmail.com', `a${i}`)
    await send('bob@vaultspecmail.com', 'for bob')

    const p1 = (await t.app.inject({ url: '/v1/messages?after=0&limit=3', headers: bearer('tok-a') })).json()
    expect(p1.messages).toHaveLength(3)
    expect(p1.more).toBe(true)
    const p2 = (await t.app.inject({ url: `/v1/messages?after=${p1.cursor}&limit=3`, headers: bearer('tok-a') })).json()
    expect(p2.messages).toHaveLength(2)
    expect(p2.more).toBe(false)
    const bob = (await t.app.inject({ url: '/v1/messages', headers: bearer('tok-b') })).json()
    expect(bob.messages).toHaveLength(1)

    // Bodies: only the owner gets one, and it opens with the owner's key
    const m = p1.messages[0]
    const theirs = await t.app.inject({ url: `/v1/messages/${m.id}/body`, headers: bearer('tok-b') })
    expect(theirs.statusCode).toBe(404)
    const body = await t.app.inject({ url: `/v1/messages/${m.id}/body`, headers: bearer('tok-a') })
    const mk = await unwrapMessageKey(alice.priv.xwing, m.wrappedKeys[0], m.id)
    expect(fromUtf8(await decryptBody(mk, new Uint8Array(body.rawPayload), m.id))).toContain('body of a0')
  })

  it('syncs state changes and deletions to other devices after their cursor', async () => {
    const carol = await user('tok-c', 'carol')
    await send('carol@vaultspecmail.com', 'c1')
    await send('carol@vaultspecmail.com', 'c2')
    const first = (await t.app.inject({ url: '/v1/messages', headers: bearer('tok-c') })).json()
    const [m1, m2] = first.messages
    const mk = await unwrapMessageKey(carol.priv.xwing, m1.wrappedKeys[0], m1.id)

    const state = await seal(mk, utf8(JSON.stringify({ read: true, section: 'work', starred: false })), AAD.state(m1.id))
    expect((await t.app.inject({ method: 'PUT', url: `/v1/messages/${m1.id}/state`, headers: bearer('tok-c'), payload: { state } })).statusCode).toBe(200)
    expect((await t.app.inject({ method: 'PUT', url: `/v1/messages/${m1.id}/state`, headers: bearer('tok-a'), payload: { state } })).statusCode).toBe(404)
    expect((await t.app.inject({ method: 'DELETE', url: `/v1/messages/${m2.id}`, headers: bearer('tok-c') })).statusCode).toBe(200)

    const changes = (await t.app.inject({ url: `/v1/messages?after=${first.cursor}`, headers: bearer('tok-c') })).json().messages
    expect(changes.map((c: { id: string }) => c.id)).toEqual([m1.id, m2.id])
    expect(JSON.parse(fromUtf8(await open(mk, changes[0].state, AAD.state(m1.id))))).toEqual({ read: true, section: 'work', starred: false })
    expect(changes[1]).toEqual({ id: m2.id, seq: changes[1].seq, deleted: true })
    expect((await t.app.inject({ url: `/v1/messages/${m2.id}/body`, headers: bearer('tok-c') })).statusCode).toBe(404)
  })

  it('saves settings with a version so two devices never overwrite each other', async () => {
    await user('tok-d', 'dana')
    const env = (c: string) => ({ v: 1, n: 'AAAAAAAAAAAAAAAA', c })
    expect((await t.app.inject({ url: '/v1/settings', headers: bearer('tok-d') })).json()).toEqual({ settings: null, version: 0 })
    expect((await t.app.inject({ method: 'PUT', url: '/v1/settings', headers: bearer('tok-d'), payload: { settings: env('first'), version: 0 } })).json()).toEqual({ version: 1 })
    expect((await t.app.inject({ method: 'PUT', url: '/v1/settings', headers: bearer('tok-d'), payload: { settings: env('stale'), version: 0 } })).statusCode).toBe(409)
    expect((await t.app.inject({ method: 'PUT', url: '/v1/settings', headers: bearer('tok-d'), payload: { settings: env('second'), version: 1 } })).json()).toEqual({ version: 2 })
    expect((await t.app.inject({ url: '/v1/settings', headers: bearer('tok-d') })).json().settings.c).toBe('second')
  })
})
