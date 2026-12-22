import { afterAll, describe, expect, it } from 'vitest'
import { buildMime, decryptBody, newMessageId, outgoingSummary, sealCopy, unwrapMessageKey, type Outgoing } from '../src/crypto/vsm.ts'
import { fromUtf8, unb64 } from '../src/crypto/vsp.ts'
import { api, newMailUser, stackDb } from './stack.ts'

const MAILPIT = 'http://127.0.0.1:8025'
const db = stackDb()
afterAll(async () => { await db.end() })

type U = Awaited<ReturnType<typeof newMailUser>>
const keyIdOf = async (u: U) => (await db.query('SELECT id FROM address_keys WHERE address = $1 AND active', [u.address])).rows[0].id as string

async function send(from: U, to: string[], subject: string, text: string, attachments?: Outgoing['attachments']) {
  const m: Outgoing = { from: { name: from.name, address: from.address }, to: to.map((a) => ({ name: '', address: a })), cc: [], subject, text, date: new Date(), messageId: newMessageId(from.address), attachments }
  const raw = buildMime(m)
  const internal = to.filter((a) => a.endsWith('@vaultspecmail.com'))
  const outside = to.filter((a) => !internal.includes(a))
  const copies = []
  for (const a of internal) {
    const d = (await api(`/v1/directory?address=${a}`, from.token)).body as { id: string; publicKeys: { xwing: string } }
    copies.push(await sealCopy(raw, outgoingSummary(m, raw, [a]), [{ id: d.id, xwing: unb64(d.publicKeys.xwing) }], 'inbox'))
  }
  copies.push(await sealCopy(raw, outgoingSummary(m, raw, []), [{ id: await keyIdOf(from), xwing: from.keys.pub.xwing }], 'sent', { read: true, starred: false, folder: 'sent', section: null }))
  return api('/v1/send', from.token, { method: 'POST', body: JSON.stringify({ from: from.address, outside: outside.length ? { recipients: outside, raw: Buffer.from(raw).toString('base64') } : null, copies }) })
}

describe('sending (Mail API → relay)', () => {
  it('sends outside mail DKIM-signed to the relay, and an encrypted copy to a VaultSpec recipient', async () => {
    const alice = await newMailUser('tx')
    const bob = await newMailUser('rx')
    const subject = `Hello from VaultSpec ${Date.now()}`
    const res = await send(alice, [bob.address, 'friend@example.net'], subject, 'Testing both kinds of recipient.')
    expect(res.status).toBe(200)

    // Outside: arrived at the relay (Mailpit), signed for vaultspecmail.com, no Bcc
    const found = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"${subject}"`)}`)).json() as { messages: { ID: string; To: { Address: string }[] }[] }
    expect(found.messages).toHaveLength(1)
    expect(found.messages[0].To.map((x) => x.Address)).toContain('friend@example.net')
    const headers = await (await fetch(`${MAILPIT}/api/v1/message/${found.messages[0].ID}/headers`)).json() as Record<string, string[]>
    expect(headers['Dkim-Signature']?.[0]).toMatch(/d=vaultspecmail\.com; .*s=vs1/s)
    expect(headers['Bcc']).toBeUndefined()

    // VaultSpec: an encrypted copy only Bob opens, vouched as from Alice
    const { rows: [m] } = await db.query("SELECT id, wrapped_keys, body_key, sent_from FROM messages WHERE user_id = $1", [bob.accountId])
    expect(m.sent_from).toBe(alice.address)
    const key = await unwrapMessageKey(bob.keys.priv.xwing, m.wrapped_keys[0], m.id)
    const blob = (await api(`/v1/messages/${m.id}/body`, bob.token)).body as ArrayBuffer
    expect(fromUtf8(await decryptBody(key, new Uint8Array(blob), m.id))).toContain(`Subject: ${subject}`)
  })

  it('works both ways: each reads the other’s message, and neither copy is readable on the server', async () => {
    const a = await newMailUser('ping')
    const b = await newMailUser('pong')
    expect((await send(a, [b.address], 'Ping', 'secret-word-ping')).status).toBe(200)
    expect((await send(b, [a.address], 'Pong', 'secret-word-pong')).status).toBe(200)
    for (const [me, word] of [[a, 'pong'], [b, 'ping']] as const) {
      const { rows } = await db.query("SELECT id, wrapped_keys, summary::text AS s, kind FROM messages WHERE user_id = $1 AND kind = 'inbox'", [me.accountId])
      expect(rows).toHaveLength(1)
      expect(rows[0].s).not.toContain('secret-word')
      const key = await unwrapMessageKey(me.keys.priv.xwing, rows[0].wrapped_keys[0], rows[0].id)
      const blob = (await api(`/v1/messages/${rows[0].id}/body`, me.token)).body as ArrayBuffer
      expect(fromUtf8(await decryptBody(key, new Uint8Array(blob), rows[0].id))).toContain(Buffer.from(`secret-word-${word}`).toString('base64').slice(0, 12))
    }
  })

  it('sends an attachment that arrives intact', async () => {
    const alice = await newMailUser('files')
    const subject = `Files ${Date.now()}`
    const data = new Uint8Array(200_000).map((_, i) => (i * 7) % 256)
    expect((await send(alice, ['friend@example.net'], subject, 'Attached.', [{ name: 'report.pdf', type: 'application/pdf', data }])).status).toBe(200)
    const found = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"${subject}"`)}`)).json() as { messages: { ID: string }[] }
    const msg = await (await fetch(`${MAILPIT}/api/v1/message/${found.messages[0].ID}`)).json() as { Attachments: { FileName: string; PartID: string; Size: number }[] }
    expect(msg.Attachments.map((a) => a.FileName)).toEqual(['report.pdf'])
    const part = new Uint8Array(await (await fetch(`${MAILPIT}/api/v1/message/${found.messages[0].ID}/part/${msg.Attachments[0].PartID}`)).arrayBuffer())
    expect(part).toEqual(data)
  })
})
