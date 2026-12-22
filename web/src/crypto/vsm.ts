/**
 * VaultSpec Mail format, version 1. Built only from the Pass primitives in vsp.ts.
 *
 * Every message gets a fresh 32-byte message key. The key is wrapped to each recipient address's X-Wing public key
 * (one wrap per address key). With it:
 *   - the full message (RFC 5322 bytes) is sealed with AES-256-GCM into the body blob kept in S3;
 *   - a summary (from, to, subject, date, preview, spam verdict…) is sealed into a JSON envelope kept in Postgres,
 *     so the inbox can be listed without downloading bodies.
 * The server encrypts mail that arrives from outside, then forgets it; it can never decrypt it again.
 */
import { b64, concat, DecryptionError, encodedPublic, hkdf, open, random, seal, unb64, utf8, fromUtf8, uuid, VERSION, xwingDecapsulate, xwingEncapsulate } from './vsp.ts'
import type { Envelope, PublicKeys } from './vsp.ts'

export const AAD = {
  messageKey: (messageId: string, keyId: string) => `vsm:v1:message-key:${messageId}:${keyId}`,
  body: (messageId: string) => `vsm:v1:message:${messageId}`,
  summary: (messageId: string) => `vsm:v1:summary:${messageId}`,
  state: (messageId: string) => `vsm:v1:state:${messageId}`,
  addressPrivateKeys: (address: string) => `vsm:v1:address-private-keys:${address}`,
  settings: (userId: string) => `vsm:v1:settings:${userId}`,
}

/** Signed with an address's own keys when they're registered: proves the device holds the private keys. */
export const addressKeyMessage = (address: string, pub: PublicKeys) =>
  concat(utf8(`vsm:v1:address-key:${address.toLowerCase()}:`), encodedPublic(pub))

export interface WrappedMessageKey { v: number; keyId: string; kem: string; n: string; c: string }

export async function wrapMessageKey(xwingPublic: Uint8Array, messageKey: Uint8Array, messageId: string, keyId: string): Promise<WrappedMessageKey> {
  const { ss, ct } = xwingEncapsulate(xwingPublic)
  const aad = AAD.messageKey(messageId, keyId)
  const env = await seal(hkdf(ss, aad), messageKey, aad)
  return { v: VERSION, keyId, kem: b64(ct), n: env.n, c: env.c }
}

export async function unwrapMessageKey(xwingSeed: Uint8Array, wrapped: WrappedMessageKey, messageId: string): Promise<Uint8Array> {
  if (wrapped.v !== VERSION) throw new DecryptionError('Unsupported key wrap version')
  const aad = AAD.messageKey(messageId, wrapped.keyId)
  const ss = xwingDecapsulate(xwingSeed, unb64(wrapped.kem))
  return open(hkdf(ss, aad), { v: VERSION, n: wrapped.n, c: wrapped.c }, aad)
}

// Body blob: 0x01 | 12-byte nonce | AES-256-GCM ciphertext and tag (the same layout as Pass attachments)
const BODY_FORMAT = 1

async function gcm(key: Uint8Array, use: 'encrypt' | 'decrypt', nonce: Uint8Array, data: Uint8Array, aad: string) {
  const k = await crypto.subtle.importKey('raw', key as BufferSource, 'AES-GCM', false, [use])
  const params = { name: 'AES-GCM', iv: nonce as BufferSource, additionalData: utf8(aad) as BufferSource }
  return new Uint8Array(use === 'encrypt'
    ? await crypto.subtle.encrypt(params, k, data as BufferSource)
    : await crypto.subtle.decrypt(params, k, data as BufferSource))
}

export async function encryptBody(messageKey: Uint8Array, raw: Uint8Array, messageId: string): Promise<Uint8Array> {
  const nonce = random(12)
  return concat(new Uint8Array([BODY_FORMAT]), nonce, await gcm(messageKey, 'encrypt', nonce, raw, AAD.body(messageId)))
}

export async function decryptBody(messageKey: Uint8Array, blob: Uint8Array, messageId: string): Promise<Uint8Array> {
  if (blob.length < 29 || blob[0] !== BODY_FORMAT) throw new DecryptionError('Unsupported message format')
  try {
    return await gcm(messageKey, 'decrypt', blob.subarray(1, 13), blob.subarray(13), AAD.body(messageId))
  } catch {
    throw new DecryptionError()
  }
}

export interface Person { name: string; address: string }

export interface Summary {
  from: Person | null
  to: Person[]
  cc: Person[]
  replyTo: Person[]
  subject: string
  date: string | null          // ISO 8601, from the Date header
  preview: string              // first ~200 characters of the text
  size: number                 // bytes of the full message
  attachments: number
  messageId: string | null     // the Message-ID header, for threading
  inReplyTo: string | null
  references: string[]
  spam: { score: number | null; action: string | null }
  deliveredTo: string[]        // which of your addresses it came in on
  listUnsubscribe: string | null
  /** Sender checks made when it arrived (outside mail only). */
  auth?: Auth | null
  /** A delivery-failure report for something you sent. */
  bounce?: Bounce | null
}

export type AuthResult = 'pass' | 'fail' | 'softfail' | 'neutral' | 'none' | 'error'
export interface Auth { spf: AuthResult | null; dkim: AuthResult | null; dmarc: AuthResult | null; spoofedVaultSpec: boolean }
export interface Bounce { recipients: string[]; status: string | null; permanent: boolean }

export const encryptSummary = (messageKey: Uint8Array, summary: Summary, messageId: string) =>
  seal(messageKey, utf8(JSON.stringify(summary)), AAD.summary(messageId))

export async function decryptSummary(messageKey: Uint8Array, envelope: Envelope, messageId: string): Promise<Summary> {
  return JSON.parse(fromUtf8(await open(messageKey, envelope, AAD.summary(messageId))))
}

// ─── Sending (on the device) ─────────────────────────────────────────────────

/** Standard base64, in chunks so long messages don't overflow the call stack. */
function base64(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

/** RFC 2047 for a header value that isn't plain ASCII. */
const word = (s: string) => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${base64(utf8(s))}?=`
const mailbox = (p: Person) => p.name && p.name !== p.address ? `${word(p.name.replace(/["\\]/g, ''))} <${p.address}>` : p.address
const wrap76 = (s: string) => s.replace(/.{1,76}/g, (l) => l + '\r\n')

export interface Outgoing {
  from: Person
  to: Person[]
  cc: Person[]
  subject: string
  text: string
  date: Date
  messageId: string            // "<…@domain>"
  inReplyTo?: string | null
  references?: string[]
  attachments?: { name: string; type: string; data: Uint8Array }[]
}

/** The message as sent: what outside recipients receive, and what every encrypted copy contains. No Bcc header. */
export function buildMime(m: Outgoing): Uint8Array {
  const headers = [
    `From: ${mailbox(m.from)}`,
    `To: ${m.to.map(mailbox).join(', ')}`,
    ...(m.cc.length ? [`Cc: ${m.cc.map(mailbox).join(', ')}`] : []),
    `Subject: ${word(m.subject)}`,
    `Date: ${m.date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: ${m.messageId}`,
    ...(m.inReplyTo ? [`In-Reply-To: ${m.inReplyTo}`] : []),
    ...(m.references?.length ? [`References: ${m.references.join(' ')}`] : []),
    'MIME-Version: 1.0',
  ]
  const text = wrap76(base64(utf8(m.text.replace(/\r?\n/g, '\r\n'))))
  const textPart = 'Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64'
  if (!m.attachments?.length) return utf8([...headers, textPart].join('\r\n') + '\r\n\r\n' + text)

  const boundary = `vsm-${uuid()}`
  const parts = [`${textPart}\r\n\r\n${text}`]
  for (const a of m.attachments) {
    const name = word(a.name.replace(/["\\\r\n]/g, '_'))
    const type = /^[\w.+-]+\/[\w.+-]+$/.test(a.type) ? a.type : 'application/octet-stream'
    parts.push(`Content-Type: ${type}; name="${name}"\r\nContent-Disposition: attachment; filename="${name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(base64(a.data))}`)
  }
  const body = parts.map((p) => `--${boundary}\r\n${p}`).join('\r\n') + `\r\n--${boundary}--\r\n`
  return utf8([...headers, `Content-Type: multipart/mixed; boundary="${boundary}"`].join('\r\n') + '\r\n\r\n' + body)
}

export const newMessageId = (from: string) => `<${uuid()}@${from.slice(from.lastIndexOf('@') + 1)}>`

export function outgoingSummary(m: Outgoing, raw: Uint8Array, deliveredTo: string[]): Summary {
  return {
    from: m.from, to: m.to, cc: m.cc, replyTo: [], subject: m.subject, date: m.date.toISOString(),
    preview: m.text.replace(/\s+/g, ' ').trim().slice(0, 200), size: raw.length, attachments: m.attachments?.length ?? 0,
    messageId: m.messageId, inReplyTo: m.inReplyTo ?? null, references: m.references ?? [],
    spam: { score: null, action: null }, listUnsubscribe: null, deliveredTo,
  }
}

export interface SealedCopy {
  id: string
  kind: 'inbox' | 'sent' | 'draft'
  wrappedKeys: WrappedMessageKey[]
  summary: Envelope
  body: string
  state: Envelope | null
}

/** One encrypted copy of a message for one mailbox: wrapped to its address keys, with its own message key. */
export async function sealCopy(raw: Uint8Array, summary: Summary, keys: { id: string; xwing: Uint8Array }[], kind: SealedCopy['kind'], state?: unknown, id = uuid()): Promise<SealedCopy> {
  const messageKey = random(32)
  const wrappedKeys: WrappedMessageKey[] = []
  for (const k of keys) wrappedKeys.push(await wrapMessageKey(k.xwing, messageKey, id, k.id))
  const copy: SealedCopy = {
    id, kind, wrappedKeys,
    summary: await encryptSummary(messageKey, summary, id),
    body: b64(await encryptBody(messageKey, raw, id)),
    state: state === undefined ? null : await seal(messageKey, utf8(JSON.stringify(state)), AAD.state(id)),
  }
  messageKey.fill(0)
  return copy
}

