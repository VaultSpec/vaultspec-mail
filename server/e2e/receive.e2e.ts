import { afterAll, describe, expect, it } from 'vitest'
import { decryptBody, decryptSummary, unwrapMessageKey } from '../src/crypto/vsm.ts'
import { fromUtf8 } from '../src/crypto/vsp.ts'
import { newMailUser, smtp, stackDb, stackStorage } from './stack.ts'

const db = stackDb()
const storage = stackStorage()
afterAll(async () => { await db.end() })

async function waitForMessages(userId: string, count: number) {
  for (let i = 0; i < 40; i++) {
    const { rows } = await db.query('SELECT * FROM messages WHERE user_id = $1 ORDER BY seq', [userId])
    if (rows.length >= count) return rows
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('message never arrived')
}

async function open(user: Awaited<ReturnType<typeof newMailUser>>, m: { id: string; wrapped_keys: never[]; summary: never; body_key: string }) {
  const keyId = (await db.query('SELECT id FROM address_keys WHERE address = $1 AND active', [user.address])).rows[0].id
  const wrap = m.wrapped_keys.find((w: { keyId: string }) => w.keyId === keyId)!
  const mk = await unwrapMessageKey(user.keys.priv.xwing, wrap, m.id)
  return { summary: await decryptSummary(mk, m.summary, m.id), raw: fromUtf8(await decryptBody(mk, await storage.get(m.body_key), m.id)) }
}

describe('receiving over SMTP (Haraka → rspamd → Mail API → S3)', () => {
  it('delivers outside mail encrypted to a real local account', async () => {
    const user = await newMailUser('rx')
    const info = await smtp().sendMail({
      from: '"Meera" <meera@example.org>', to: user.address, subject: 'Lunch on Friday?',
      text: 'Shall we try the new place near the office? Code word: tangerine.',
    })
    expect(info.accepted).toEqual([user.address])

    const [m] = await waitForMessages(user.accountId, 1)
    const stored = JSON.stringify(m) + Buffer.from(await storage.get(m.body_key)).toString('latin1')
    expect(stored).not.toContain('tangerine')
    expect(stored).not.toContain('Lunch')

    const { summary, raw } = await open(user, m)
    expect(summary.subject).toBe('Lunch on Friday?')
    expect(summary.from?.address).toBe('meera@example.org')
    expect(summary.preview).toContain('tangerine')
    expect(typeof summary.spam.score).toBe('number')        // rspamd scored it before encryption
    expect(raw).toContain('X-Rspamd-Score')
    // example.org publishes "v=spf1 -all" and DMARC p=reject, so mail claiming to be from it fails both
    expect(summary.auth).toMatchObject({ spf: 'fail', dmarc: 'fail', spoofedVaultSpec: false })
  })

  it('flags spam (GTUBE) without refusing it', async () => {
    const user = await newMailUser('spam')
    await smtp().sendMail({
      from: 'offers@example.net', to: user.address, subject: 'You won',
      text: 'XJS*C4JDBQADN1.NSBN3*2IDNEN*GTUBE-STANDARD-ANTI-UBE-TEST-EMAIL*C.34X',
    })
    const [m] = await waitForMessages(user.accountId, 1)
    const { summary } = await open(user, m)
    expect(summary.spam.action).toBe('reject')
    expect(summary.spam.score).toBeGreaterThanOrEqual(15)
  })

  it('refuses addresses that have no Mail key at RCPT', async () => {
    await expect(smtp().sendMail({ from: 'a@example.com', to: 'nobody-here@vaultspecmail.com', subject: 'x', text: 'x' }))
      .rejects.toThrow(/No such mailbox|550|554/)
  })

  it('runs sender checks, and files a fake VaultSpec sender as spam', async () => {
    const user = await newMailUser('auth')
    await smtp().sendMail({ from: '"VaultSpec Support" <support@vaultspecmail.com>', to: user.address, subject: 'Verify your account now', text: 'Click this link to keep your account.' })
    const [m] = await waitForMessages(user.accountId, 1)
    const { summary } = await open(user, m)
    expect(summary.auth?.spoofedVaultSpec).toBe(true)
    expect(summary.spam.action).toBe('reject')

  })
})
