import { randomUUID } from 'node:crypto'
import nodemailer from 'nodemailer'
import type { Deps } from './app.ts'
import type { CloudAccount } from './cloud.ts'
import { deliver } from './deliver.ts'
import { SYSTEM_FROM } from './system.ts'

const BRAND = {
  ember: '#ff5a36', accent: '#d83a16', ink: '#17181c', muted: '#6b6f7a', paper: '#faf6f3',
  logo: 'https://vaultspec.me/email/vaultspec-logo.png',
  font: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif",
}

const escape = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** The welcome, in the same design as VaultSpec's other emails (Cloud's mail.ts): logo top left, Ember orange. */
export function welcomeMessage(account: Pick<CloudAccount, 'username' | 'addresses'>, to: string) {
  const name = account.username ?? to.split('@')[0]
  const addresses = account.addresses.filter((a) => a.active).sort((a, b) => Number(b.main) - Number(a.main)).map((a) => a.address)
  const yours = addresses.length > 1 ? `${addresses.slice(0, -1).join(', ')} and ${addresses.at(-1)}` : addresses[0] ?? to
  const paragraphs = [
    `Thank you for choosing VaultSpec. We're really glad you're here.`,
    `This inbox is yours now: ${yours}. Everything that arrives here is encrypted before it's stored, and only your devices hold the keys to open it. Not even we can read your mail.`,
    `The same account signs you in to VaultSpec Pass, Authenticator and Drive, with one password and one recovery key. Keep that recovery key somewhere safe: it's the only way back in if you ever forget your password.`,
    `If you haven't yet, turning on two-step sign-in in Settings is a good next step. And when you're ready, let the people you write to know about your new address.`,
    `If anything isn't working the way you'd expect, write to support@vaultspec.in and a real person will get back to you.`,
  ]
  const subject = `Welcome to VaultSpec, ${name}`
  const text = `Hi ${name},\n\n${paragraphs.join('\n\n')}\n\nThanks again for being here.\nThe VaultSpec team`
  const b = BRAND
  const p = (t: string) => `<p style="margin:0 0 16px">${escape(t)}</p>`
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(subject)}</title></head>
<body style="margin:0;padding:0;background:${b.paper}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${b.paper}"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;background:#ffffff;border-radius:20px;overflow:hidden;font-family:${b.font};color:${b.ink}">
<tr><td style="height:4px;line-height:4px;font-size:0;background:${b.ember};background-image:linear-gradient(90deg,#ff5a36,#ff2e7e)">&nbsp;</td></tr>
<tr><td style="padding:24px 32px 0"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="vertical-align:middle"><img src="${b.logo}" width="32" height="32" alt="" style="display:block;border:0;border-radius:8px"></td>
<td style="vertical-align:middle;padding-left:10px;font-size:17px;font-weight:700;letter-spacing:-0.2px">VaultSpec</td>
</tr></table></td></tr>
<tr><td style="padding:28px 32px 32px;font-size:15px;line-height:23px">
<h1 style="font-size:22px;line-height:28px;font-weight:700;margin:0 0 16px">Hi ${escape(name)},</h1>
${paragraphs.map(p).join('\n')}
<p style="margin:24px 0 0">Thanks again for being here.<br><span style="color:${b.accent};font-weight:600">The VaultSpec team</span></p>
</td></tr></table>
<p style="font-family:${b.font};font-size:12px;line-height:18px;color:${b.muted};margin:16px 0 0">VaultSpec · <a href="https://vaultspec.me" style="color:${b.muted}">vaultspec.me</a></p>
</td></tr></table></body></html>`
  return { subject, text, html }
}

const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' })

/**
 * The first time an account sets up an address in VaultSpec Mail, a welcome lands in that inbox. It's made here and
 * stored like arriving mail (encrypted to the new key), never sent over SMTP. Once per account; failures are logged
 * and tried again on the next key set-up.
 */
export async function welcomeOnce(deps: Deps, account: CloudAccount, address: string, log: { warn: (o: object, m: string) => void }) {
  if (!deps.config.WELCOME_MESSAGE) return
  try {
    const claimed = await deps.db.query(
      'INSERT INTO welcomes (user_id, address) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING RETURNING user_id', [account.id, address])
    if (!claimed.rowCount) return
    const m = welcomeMessage(account, address)
    const built = await composer.sendMail({
      from: SYSTEM_FROM, to: address, subject: m.subject, text: m.text, html: m.html,
      messageId: `<${randomUUID()}@vaultspecmail.com>`, headers: { 'Auto-Submitted': 'auto-generated' },
    })
    try {
      // Made inside VaultSpec Mail: it never crossed SMTP, so it carries passing checks rather than looking spoofed
      const [id] = await deliver(deps, {
        recipients: [address], raw: built.message as Buffer, spam: { score: 0, action: 'no action' },
        symbols: ['R_SPF_ALLOW', 'R_DKIM_ALLOW', 'DMARC_POLICY_ALLOW'],
      })
      await deps.db.query('UPDATE welcomes SET message_id = $2 WHERE user_id = $1', [account.id, id ?? null])
    } catch (err) {
      await deps.db.query('DELETE FROM welcomes WHERE user_id = $1', [account.id])
      throw err
    }
  } catch (err) {
    log.warn({ err }, 'welcome not delivered')
  }
}
