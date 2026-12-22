import { describe, expect, it } from 'vitest'
import * as M from '../src/crypto/vsm.ts'
import { DecryptionError, publicKeysOf, random, utf8 } from '../src/crypto/vsp.ts'

const keys = () => { const priv = { xwing: random(32), ed25519: random(32), mldsa65: random(32) }; return { priv, pub: publicKeysOf(priv) } }

describe('the Mail format', () => {
  it('wraps a message key to an address and back', async () => {
    const { priv, pub } = keys()
    const mk = random(32)
    const w = await M.wrapMessageKey(pub.xwing, mk, 'm1', 'k1')
    expect(await M.unwrapMessageKey(priv.xwing, w, 'm1')).toEqual(mk)
    await expect(M.unwrapMessageKey(priv.xwing, w, 'm2')).rejects.toBeInstanceOf(DecryptionError)
    await expect(M.unwrapMessageKey(keys().priv.xwing, w, 'm1')).rejects.toBeInstanceOf(DecryptionError)
  })

  it('seals bodies and summaries to their message only', async () => {
    const mk = random(32)
    const raw = utf8('Subject: hi\r\n\r\nhello')
    const blob = await M.encryptBody(mk, raw, 'm1')
    expect(await M.decryptBody(mk, blob, 'm1')).toEqual(raw)
    await expect(M.decryptBody(mk, blob, 'm2')).rejects.toBeInstanceOf(DecryptionError)
    const summary = { from: null, to: [], cc: [], replyTo: [], subject: 'hi', date: null, preview: 'hello', size: 20, attachments: 0,
      messageId: null, inReplyTo: null, references: [], spam: { score: 1, action: 'no action' }, listUnsubscribe: null, deliveredTo: ['a@vaultspecmail.com'] }
    const env = await M.encryptSummary(mk, summary, 'm1')
    expect(await M.decryptSummary(mk, env, 'm1')).toEqual(summary)
    await expect(M.decryptSummary(mk, env, 'm2')).rejects.toBeInstanceOf(DecryptionError)
  })
})
