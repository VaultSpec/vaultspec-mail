import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { simpleParser } from 'mailparser'
import { buildMime, decryptSummary, newMessageId, unwrapMessageKey } from '../src/crypto/vsm.ts'
import { utf8 } from '../src/crypto/vsp.ts'
import { authFrom } from '../src/summary.ts'
import { bearer, newAddressKeys, setup } from './helpers.ts'

describe('sender checks', () => {
  it('reads rspamd’s SPF, DKIM and DMARC symbols', () => {
    expect(authFrom(['R_SPF_ALLOW', 'R_DKIM_ALLOW', 'DMARC_POLICY_ALLOW', 'BAYES_HAM'], 'a@example.com'))
      .toEqual({ spf: 'pass', dkim: 'pass', dmarc: 'pass', spoofedVaultSpec: false })
    expect(authFrom(['R_SPF_FAIL', 'R_DKIM_REJECT', 'DMARC_POLICY_REJECT'], 'a@example.com'))
      .toEqual({ spf: 'fail', dkim: 'fail', dmarc: 'fail', spoofedVaultSpec: false })
    expect(authFrom([], 'a@example.com')).toEqual({ spf: null, dkim: null, dmarc: null, spoofedVaultSpec: false })
  })

  it('flags outside mail claiming to be from our own domains, unless it has a passing DKIM signature', () => {
    expect(authFrom(['R_SPF_NA'], 'ceo@vaultspecmail.com')).toMatchObject({ dmarc: 'fail', spoofedVaultSpec: true })
    expect(authFrom(['R_DKIM_ALLOW'], 'someone@vaultspec.me')).toMatchObject({ spoofedVaultSpec: false })
  })
})

describe('arriving mail', () => {
  let t: Awaited<ReturnType<typeof setup>>
  let keys: Awaited<ReturnType<typeof newAddressKeys>>
  beforeAll(async () => {
    t = await setup()
    t.cloud.add('tok', 'ravi')
    keys = await newAddressKeys('ravi@vaultspecmail.com')
    await t.app.inject({ method: 'PUT', url: '/v1/addresses/ravi@vaultspecmail.com/key', headers: bearer('tok'), payload: keys.body })
  })
  afterAll(async () => { await t.close() })

  async function arrive(raw: string, symbols: string[] = []) {
    await t.app.inject({ method: 'POST', url: '/internal/deliver', headers: { authorization: 'Bearer test-internal-token-123' }, payload: {
      mailFrom: '', recipients: ['ravi@vaultspecmail.com'], spam: { score: 0.5, action: 'no action', symbols }, raw: Buffer.from(raw).toString('base64'),
    } })
    const { rows: [m] } = await t.db.query('SELECT * FROM messages ORDER BY seq DESC LIMIT 1')
    return decryptSummary(await unwrapMessageKey(keys.priv.xwing, m.wrapped_keys[0], m.id), m.summary, m.id)
  }

  it('files a spoofed VaultSpec sender as spam', async () => {
    const s = await arrive('From: Support <support@vaultspecmail.com>\r\nSubject: Verify your account\r\n\r\nClick here', ['R_SPF_NA'])
    expect(s.spam.action).toBe('reject')
    expect(s.auth?.spoofedVaultSpec).toBe(true)
  })

  it('recognises a delivery failure report and who it failed for', async () => {
    const dsn = [
      'From: Mail Delivery System <MAILER-DAEMON@mx.example.com>',
      'To: ravi@vaultspecmail.com',
      'Subject: Undelivered Mail Returned to Sender',
      'MIME-Version: 1.0',
      'Content-Type: multipart/report; report-type=delivery-status; boundary="b1"',
      '',
      '--b1',
      'Content-Type: text/plain',
      '',
      'Your message could not be delivered.',
      '--b1',
      'Content-Type: message/delivery-status',
      '',
      'Reporting-MTA: dns; mx.example.com',
      '',
      'Final-Recipient: rfc822; nobody@example.com',
      'Action: failed',
      'Status: 5.1.1',
      '--b1--',
      '',
    ].join('\r\n')
    const s = await arrive(dsn, ['R_SPF_ALLOW'])
    expect(s.bounce).toEqual({ recipients: ['nobody@example.com'], status: '5.1.1', permanent: true })
    expect(s.auth?.spf).toBe('pass')
  })
})

describe('attachments in sent mail', () => {
  it('builds a multipart message that mail clients read back exactly', async () => {
    const data = new Uint8Array([0, 1, 2, 255, 254, 10, 13])
    const raw = buildMime({
      from: { name: 'Asha', address: 'asha@vaultspecmail.com' }, to: [{ name: '', address: 'x@example.com' }], cc: [],
      subject: 'Files', text: 'Two files attached.', date: new Date(), messageId: newMessageId('asha@vaultspecmail.com'),
      attachments: [{ name: 'résumé "2027".pdf', type: 'application/pdf', data }, { name: 'data.bin', type: 'not a type', data: utf8('hello') }],
    })
    const mail = await simpleParser(Buffer.from(raw))
    expect(mail.text?.trim()).toBe('Two files attached.')
    expect(mail.attachments.map((a) => [a.filename, a.contentType])).toEqual([['résumé _2027_.pdf', 'application/pdf'], ['data.bin', 'application/octet-stream']])
    expect([...mail.attachments[0].content]).toEqual([...data])
  })
})
