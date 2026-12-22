import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { simpleParser } from 'mailparser'
import { AAD, buildMime, decryptBody, decryptSummary, newMessageId, outgoingSummary, sealCopy, unwrapMessageKey, type Outgoing } from '../src/crypto/vsm.ts'
import { fromUtf8, open, unb64 } from '../src/crypto/vsp.ts'
import { bearer, newAddressKeys, setup } from './helpers.ts'

let t: Awaited<ReturnType<typeof setup>>
beforeAll(async () => { t = await setup() })
afterAll(async () => { await t.close() })

async function user(token: string, name: string) {
  t.cloud.add(token, name)
  const address = `${name}@vaultspecmail.com`
  const k = await newAddressKeys(address)
  const res = await t.app.inject({ method: 'PUT', url: `/v1/addresses/${address}/key`, headers: bearer(token), payload: k.body })
  return { token, address, keys: k, keyId: res.json().id as string }
}

type User = Awaited<ReturnType<typeof user>>

/** What a device does: look up VaultSpec recipients, seal a copy for each and one for Sent, send the rest outside. */
async function deviceSend(from: User, to: string[], subject: string, text: string, opts: { sentState?: unknown } = {}) {
  const m: Outgoing = {
    from: { name: 'Sender', address: from.address }, to: to.map((a) => ({ name: '', address: a })), cc: [],
    subject, text, date: new Date(), messageId: newMessageId(from.address),
  }
  const raw = buildMime(m)
  const internal = to.filter((a) => /@vaultspec(mail\.com|\.me)$/.test(a))
  const outside = to.filter((a) => !internal.includes(a))
  const copies = []
  for (const a of internal) {
    const d = (await t.app.inject({ url: `/v1/directory?address=${a}`, headers: bearer(from.token) })).json()
    copies.push(await sealCopy(raw, outgoingSummary(m, raw, [a]), [{ id: d.id, xwing: unb64(d.publicKeys.xwing) }], 'inbox'))
  }
  copies.push(await sealCopy(raw, outgoingSummary(m, raw, []), [{ id: from.keyId, xwing: from.keys.pub.xwing }], 'sent',
    opts.sentState ?? { read: true, starred: false, folder: 'sent', section: null }))
  return t.app.inject({ method: 'POST', url: '/v1/send', headers: bearer(from.token), payload: {
    from: from.address, outside: outside.length ? { recipients: outside, raw: Buffer.from(raw).toString('base64') } : null, copies,
  } })
}

async function inbox(u: User) {
  return (await t.app.inject({ url: '/v1/messages', headers: bearer(u.token) })).json().messages
}

async function openIt(u: User, m: { id: string; wrappedKeys: never[]; summary: never }) {
  const w = m.wrappedKeys.find((x: { keyId: string }) => x.keyId === u.keyId)!
  const key = await unwrapMessageKey(u.keys.priv.xwing, w, m.id)
  const body = await t.app.inject({ url: `/v1/messages/${m.id}/body`, headers: bearer(u.token) })
  return { key, summary: await decryptSummary(key, m.summary, m.id), raw: fromUtf8(await decryptBody(key, new Uint8Array(body.rawPayload), m.id)) }
}

describe('sending', () => {
  let alice: User, bob: User
  beforeAll(async () => { alice = await user('tok-alice', 'alice'); bob = await user('tok-bob', 'bob') })

  it('delivers end to end between VaultSpec addresses and keeps an encrypted Sent copy', async () => {
    const res = await deviceSend(alice, [bob.address], 'Plans for Friday — ✓', 'See you at 7.\n\nAlice')
    expect(res.json()).toEqual({ sent: true, copies: 2 })
    expect(t.outbound.sent).toHaveLength(0)

    const [got] = await inbox(bob)
    expect(got.kind).toBe('inbox')
    expect(got.sentFrom).toBe(alice.address)        // the server vouches for who sent it
    expect(got.state).toBeNull()
    const { summary, raw } = await openIt(bob, got)
    expect(summary.subject).toBe('Plans for Friday — ✓')
    const parsed = await simpleParser(Buffer.from(raw))
    expect(parsed.subject).toBe('Plans for Friday — ✓')
    expect(parsed.text?.trim()).toBe('See you at 7.\n\nAlice')

    const [mine] = await inbox(alice)
    expect(mine.kind).toBe('sent')
    const opened = await openIt(alice, mine)
    expect(JSON.parse(fromUtf8(await open(opened.key, mine.state, AAD.state(mine.id))))).toMatchObject({ folder: 'sent', read: true })
  })

  it('hands outside mail to the relay as written, and stores nothing if the relay refuses', async () => {
    const res = await deviceSend(alice, ['friend@example.com', bob.address], 'Mixed', 'Hello both')
    expect(res.json()).toEqual({ sent: true, copies: 2 })
    expect(t.outbound.sent).toHaveLength(1)
    expect(t.outbound.sent[0].recipients).toEqual(['friend@example.com'])
    expect(t.outbound.sent[0].from).toBe(alice.address)

    t.outbound.fail = true
    const before = (await inbox(bob)).length
    const failed = await deviceSend(alice, ['friend@example.com', bob.address], 'Down', 'x')
    expect(failed.statusCode).toBe(502)
    expect((await inbox(bob)).length).toBe(before)
    t.outbound.fail = false
  })

  it('refuses sending as someone else or filing copies wrongly', async () => {
    const m: Outgoing = { from: { name: '', address: bob.address }, to: [{ name: '', address: 'x@example.com' }], cc: [], subject: 's', text: 't', date: new Date(), messageId: newMessageId(bob.address) }
    const raw = buildMime(m)
    const sentToBob = await sealCopy(raw, outgoingSummary(m, raw, []), [{ id: bob.keyId, xwing: bob.keys.pub.xwing }], 'sent', {})
    const mineSent = await sealCopy(raw, outgoingSummary(m, raw, []), [{ id: alice.keyId, xwing: alice.keys.pub.xwing }], 'sent', {})
    const post = (payload: Record<string, unknown>) => t.app.inject({ method: 'POST', url: '/v1/send', headers: bearer('tok-alice'), payload })
    const outside = { recipients: ['x@example.com'], raw: Buffer.from(raw).toString('base64') }

    expect((await post({ from: bob.address, outside: null, copies: [mineSent] })).json().error).toBe('not_your_address')
    expect((await post({ from: alice.address, outside: null, copies: [sentToBob] })).json().error).toBe('bad_copies')
    expect((await post({ from: alice.address, outside, copies: [mineSent] })).json().error).toBe('from_mismatch')
    expect((await post({ from: alice.address, outside: { ...outside, recipients: [bob.address] }, copies: [mineSent] })).json().error).toBe('internal_outside')
  })
})

describe('drafts', () => {
  let carol: User, dan: User
  beforeAll(async () => { carol = await user('tok-carol', 'carol'); dan = await user('tok-dan', 'dan') })

  async function saveDraft(u: User, id: string, subject: string) {
    const m: Outgoing = { from: { name: '', address: u.address }, to: [{ name: '', address: 'x@example.com' }], cc: [], subject, text: 'draft text', date: new Date(), messageId: newMessageId(u.address) }
    const raw = buildMime(m)
    const c = await sealCopy(raw, outgoingSummary(m, raw, []), [{ id: u.keyId, xwing: u.keys.pub.xwing }], 'draft', { read: true, starred: false, folder: 'drafts', section: null }, id)
    return t.app.inject({ method: 'PUT', url: `/v1/drafts/${id}`, headers: bearer(u.token), payload: { wrappedKeys: c.wrappedKeys, summary: c.summary, body: c.body, state: c.state } })
  }

  it('replaces a draft in place, keeps it private, and deletes it when it’s sent', async () => {
    const id = crypto.randomUUID()
    expect((await saveDraft(carol, id, 'v1')).statusCode).toBe(200)
    const second = await saveDraft(carol, id, 'v2')
    expect(second.statusCode).toBe(200)
    const drafts = (await inbox(carol)).filter((m: { id: string }) => m.id === id)
    expect(drafts).toHaveLength(1)
    expect(drafts[0].kind).toBe('draft')
    expect((await openIt(carol, drafts[0])).summary.subject).toBe('v2')

    expect((await saveDraft(dan, id, 'hijack')).json().error).toBe('not_a_draft')

    const cursor = drafts[0].seq
    const m: Outgoing = { from: { name: '', address: carol.address }, to: [{ name: '', address: dan.address }], cc: [], subject: 'v2', text: 'final', date: new Date(), messageId: newMessageId(carol.address) }
    const raw = buildMime(m)
    const d = (await t.app.inject({ url: `/v1/directory?address=${dan.address}`, headers: bearer(carol.token) })).json()
    const res = await t.app.inject({ method: 'POST', url: '/v1/send', headers: bearer(carol.token), payload: {
      draftId: id, from: carol.address, outside: null, copies: [
        await sealCopy(raw, outgoingSummary(m, raw, [dan.address]), [{ id: d.id, xwing: unb64(d.publicKeys.xwing) }], 'inbox'),
        await sealCopy(raw, outgoingSummary(m, raw, []), [{ id: carol.keyId, xwing: carol.keys.pub.xwing }], 'sent', {}),
      ] } })
    expect(res.statusCode).toBe(200)
    const changes = (await t.app.inject({ url: `/v1/messages?after=${cursor}`, headers: bearer(carol.token) })).json().messages
    expect(changes.find((c: { id: string }) => c.id === id)).toMatchObject({ deleted: true })
  })
})
