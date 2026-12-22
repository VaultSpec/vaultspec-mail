import { simpleParser } from 'mailparser'
import type { AddressObject, ParsedMail } from 'mailparser'
import type { Auth, AuthResult, Bounce, Person, Summary } from './crypto/vsm.ts'

const PREVIEW_CHARS = 200

function people(field: AddressObject | AddressObject[] | undefined): Person[] {
  const list = Array.isArray(field) ? field : field ? [field] : []
  return list.flatMap((a) => a.value).flatMap((v) =>
    v.group ? v.group.map((g) => ({ name: g.name ?? '', address: (g.address ?? '').toLowerCase() }))
      : [{ name: v.name ?? '', address: (v.address ?? '').toLowerCase() }])
}

function previewOf(mail: ParsedMail): string {
  const text = mail.text ?? (typeof mail.html === 'string' ? mail.html.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ') : '')
  return text.replace(/\s+/g, ' ').trim().slice(0, PREVIEW_CHARS)
}

/** A header exactly as sent. mailparser folds some (List-*) into structured values, so read its raw lines. */
const header = (mail: ParsedMail, name: string): string | null => {
  const line = mail.headerLines.find((h) => h.key === name)
  if (!line) return null
  return line.line.slice(line.line.indexOf(':') + 1).replace(/\r?\n[ \t]+/g, ' ').trim()
}

const VAULTSPEC = ['vaultspecmail.com', 'vaultspec.me']

const pick = (symbols: Set<string>, table: [string, AuthResult][]): AuthResult | null => table.find(([s]) => symbols.has(s))?.[1] ?? null

/** rspamd's SPF, DKIM and DMARC symbols as results. Mail can't legitimately arrive over SMTP from our own domains
 * (ours goes through the API), so that's flagged unless it carries a passing DKIM signature (a forwarded copy). */
export function authFrom(symbolNames: string[], fromAddress: string | null): Auth {
  const s = new Set(symbolNames)
  const auth: Auth = {
    spf: pick(s, [['R_SPF_ALLOW', 'pass'], ['R_SPF_FAIL', 'fail'], ['R_SPF_SOFTFAIL', 'softfail'], ['R_SPF_NEUTRAL', 'neutral'], ['R_SPF_DNSFAIL', 'error'], ['R_SPF_PERMFAIL', 'error'], ['R_SPF_NA', 'none']]),
    dkim: pick(s, [['R_DKIM_ALLOW', 'pass'], ['R_DKIM_REJECT', 'fail'], ['R_DKIM_TEMPFAIL', 'error'], ['R_DKIM_PERMFAIL', 'error'], ['R_DKIM_NA', 'none']]),
    dmarc: pick(s, [['DMARC_POLICY_ALLOW', 'pass'], ['DMARC_POLICY_ALLOW_WITH_FAILURES', 'pass'], ['DMARC_POLICY_REJECT', 'fail'], ['DMARC_POLICY_QUARANTINE', 'fail'], ['DMARC_POLICY_SOFTFAIL', 'fail'], ['DMARC_BAD_POLICY', 'error'], ['DMARC_DNSFAIL', 'error'], ['DMARC_NA', 'none']]),
    spoofedVaultSpec: false,
  }
  const domain = fromAddress?.slice(fromAddress.lastIndexOf('@') + 1) ?? ''
  if (VAULTSPEC.includes(domain) && auth.dkim !== 'pass') { auth.spoofedVaultSpec = true; auth.dmarc = 'fail' }
  return auth
}

/** A delivery-status report (RFC 3464): who it failed for and why. */
function bounceOf(mail: ParsedMail, raw: Buffer): Bounce | null {
  const ct = mail.headers.get('content-type') as { value?: string; params?: Record<string, string> } | undefined
  if (ct?.value?.toLowerCase() !== 'multipart/report' || ct.params?.['report-type']?.toLowerCase() !== 'delivery-status') return null
  // mailparser folds the status part into the text, so read it from the message itself: from the first
  // per-recipient field on (the returned original, if included, comes after and has none of these fields)
  const all = raw.toString('latin1')
  const start = all.search(/^(?:Final|Original)-Recipient:/im)
  const text = start < 0 ? '' : all.slice(start)
  const recipients = [...text.matchAll(/^(?:Final|Original)-Recipient:\s*rfc822;\s*<?([^>\s]+)>?/gim)].map((m) => m[1].toLowerCase())
  const status = /^Status:\s*([245]\.\d{1,3}\.\d{1,3})/im.exec(text)?.[1] ?? null
  const action = /^Action:\s*(\w+)/im.exec(text)?.[1]?.toLowerCase()
  return { recipients: [...new Set(recipients)], status, permanent: action === 'failed' || status?.startsWith('5') === true }
}

/** What the inbox list needs, read from the message in memory just before it's encrypted. Nothing here is stored as is. */
export async function summarize(raw: Buffer, spam: Summary['spam'], deliveredTo: string[], symbols?: string[]): Promise<Summary> {
  const mail = await simpleParser(raw, { skipHtmlToText: false, skipTextToHtml: true, skipImageLinks: true })
  const refs = mail.references
  const from = people(mail.from)[0] ?? null
  const auth = symbols ? authFrom(symbols, from?.address ?? null) : null
  return {
    from,
    to: people(mail.to),
    cc: people(mail.cc),
    replyTo: people(mail.replyTo),
    subject: mail.subject ?? '',
    date: mail.date ? mail.date.toISOString() : null,
    preview: previewOf(mail),
    size: raw.length,
    attachments: mail.attachments.filter((a) => a.contentDisposition !== 'inline').length,
    messageId: mail.messageId ?? null,
    inReplyTo: mail.inReplyTo ?? null,
    references: Array.isArray(refs) ? refs : refs ? [refs] : [],
    spam,
    listUnsubscribe: header(mail, 'list-unsubscribe'),
    deliveredTo,
    auth,
    bounce: bounceOf(mail, raw),
  }
}
