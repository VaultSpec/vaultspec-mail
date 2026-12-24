import { randomUUID } from 'node:crypto'
import nodemailer from 'nodemailer'
import type { Deps } from './app.ts'
import type { CloudAccount } from './cloud.ts'
import { deliver } from './deliver.ts'
import { SYSTEM_FROM } from './system.ts'

const BRAND = {
  ink: '#16213a', body: '#34405a', muted: '#56607a', paper: '#fbfbf8', tint: '#f1f3f7', line: '#e1e5ec',
  logo: 'https://vaultspec.me/email/vaultspec-logo.png',
  font: "'Public Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif",
  serif: "'Source Serif 4',Georgia,'Times New Roman',serif",
}

const escape = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/**
 * The welcome, laid out like VaultSpec's other emails (Cloud's mail.ts): a letter on paper, logo and name at the top
 * left over a hairline, a serif greeting, navy ink. The new addresses sit on their own lines, on a grey tint.
 */
export function welcomeMessage(account: Pick<CloudAccount, 'username' | 'addresses'>, to: string) {
  const name = account.username ?? to.split('@')[0]
  const addresses = account.addresses.filter((a) => a.active).sort((a, b) => Number(b.main) - Number(a.main)).map((a) => a.address)
  const yours = addresses.length ? addresses : [to]
  const before = [`Thank you for choosing VaultSpec. We're really glad you're here.`,
    yours.length > 1 ? 'These addresses are yours now:' : 'This address is yours now:']
  const after = [
    `Everything that arrives here is encrypted before it's stored, and only your devices hold the keys to open it. Not even we can read your mail.`,
    `The same account signs you in to VaultSpec Pass, Authenticator and Drive, with one password and one recovery key. Keep that recovery key somewhere safe: it's the only way back in if you ever forget your password.`,
    `If you haven't yet, turning on two-step sign-in in Settings is a good next step. And when you're ready, let the people you write to know about your new address.`,
    `If anything isn't working the way you'd expect, write to support@vaultspec.me and a real person will get back to you.`,
  ]
  const subject = `Welcome to VaultSpec, ${name}`
  const text = `Hi ${name},\n\n${before.join('\n\n')}\n\n${yours.map((a) => `  ${a}`).join('\n')}\n\n${after.join('\n\n')}\n\nThanks again for being here.\nThe VaultSpec team`
  const b = BRAND
  const p = (t: string) => `<p style="margin:0 0 16px">${escape(t)}</p>`
  const list = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;background:${b.tint};border:1px solid ${b.line};border-radius:6px"><tr><td style="padding:12px 18px;font-size:16px;line-height:26px;font-weight:600;color:${b.ink}">${yours.map(escape).join('<br>')}</td></tr></table>`
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escape(subject)}</title></head>
<body style="margin:0;padding:0;background:${b.paper};-webkit-text-size-adjust:100%">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${b.paper}"><tr><td align="center" style="padding:32px 20px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;font-family:${b.font};color:${b.body}">
<tr><td style="padding:0 0 18px;border-bottom:1px solid ${b.line}"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="vertical-align:middle"><img src="${b.logo}" width="28" height="28" alt="" style="display:block;border:0;border-radius:6px"></td>
<td style="vertical-align:middle;padding-left:10px;font-size:16px;font-weight:700;letter-spacing:-0.1px;color:${b.ink}">VaultSpec</td>
</tr></table></td></tr>
<tr><td style="padding:30px 0 8px;font-size:16px;line-height:26px;color:${b.body}">
<h1 style="font-family:${b.serif};font-size:26px;line-height:32px;font-weight:600;letter-spacing:-0.2px;margin:0 0 16px;color:${b.ink}">Hi ${escape(name)},</h1>
${before.map(p).join('\n')}
${list}
${after.map(p).join('\n')}
<p style="margin:24px 0 16px">Thanks again for being here.<br><span style="color:${b.ink};font-weight:600">The VaultSpec team</span></p>
</td></tr>
<tr><td style="padding:24px 0 0;border-top:1px solid ${b.line};font-size:12px;line-height:18px;color:${b.muted}">VaultSpec · <a href="https://vaultspec.me" style="color:${b.muted}">vaultspec.me</a></td></tr>
</table>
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
