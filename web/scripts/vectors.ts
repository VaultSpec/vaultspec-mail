// Writes spec/vsm-vectors.json and spec/sorter-vectors.json from the web code, so other apps (Android, iOS,
// desktop) can check their ports against it. Run from web/: node scripts/vectors.ts
// The crypto values are random each run; commit the output and copy it into each app's spec/ folder.
import { writeFileSync } from 'node:fs'
import { AAD, decryptBody, encryptBody, encryptSummary, unwrapMessageKey, wrapMessageKey, addressKeyMessage, type Summary } from '../src/crypto/vsm.ts'
import { b64, encryptJSON, keysToJSON, publicKeysOf, random, seal, sign, utf8, xwingPublicKey, type PrivateKeys } from '../src/crypto/vsp.ts'
import { addRule, classify, DEFAULT_SECTIONS, type Rule } from '../src/sorter.ts'
import { CONTACTS, DEFAULT_RULES, sampleMail } from '../src/data.ts'

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
const out = new URL('../../spec/', import.meta.url)

// ─── Mail format ─────────────────────────────────────────────────────────────
const seed = random(32)
const priv: PrivateKeys = { xwing: seed, ed25519: random(32), mldsa65: random(32) }
const messageId = '0b8f3c2e-4d7a-4c55-9b1e-7f2a6d9e1c40'
const keyId = '5d1e7c9a-2b3f-4e8d-a6c1-0f9e8d7c6b5a'
const messageKey = random(32)
const wrapped = await wrapMessageKey(xwingPublicKey(seed), messageKey, messageId, keyId)
if (hex(await unwrapMessageKey(seed, wrapped, messageId)) !== hex(messageKey)) throw new Error('unwrap')
const summary: Summary = {
  from: { name: 'Ananya Rao', address: 'ananya@vaultspecmail.com' }, to: [{ name: 'Asha Verma', address: 'asha@vaultspecmail.com' }],
  cc: [], replyTo: [], subject: 'Dinner on Saturday? 🍲', date: '2026-12-23T12:20:00.000Z', preview: 'Booked the place near Jubilee Hills for 8.',
  size: 412, attachments: 0, messageId: '<a1@vaultspecmail.com>', inReplyTo: null, references: [],
  spam: { score: null, action: null }, deliveredTo: ['asha@vaultspecmail.com'], listUnsubscribe: null, auth: null, bounce: null,
}
const raw = utf8('From: Ananya Rao <ananya@vaultspecmail.com>\r\nTo: asha@vaultspecmail.com\r\nSubject: Dinner on Saturday?\r\n\r\nBooked the place near Jubilee Hills for 8.\r\n')
const body = await encryptBody(messageKey, raw, messageId)
await decryptBody(messageKey, body, messageId)
const state = { read: true, starred: false, folder: 'inbox', section: 'work' }
const userId = 'a3c5e7f9-1b2d-4f6a-8c0e-2d4f6a8c0e1b'
const settingsKey = random(32)
const settings = { sections: DEFAULT_SECTIONS, rules: DEFAULT_RULES }
// What PUT /v1/addresses/:address/key carries, made as the web's Live.ensureAddressKeys makes it
const mailKey = random(32)
const owned = 'asha@vaultspecmail.com'
const addressKeys = {
  mailKey: hex(mailKey), address: owned, publicKeys: keysToJSON(publicKeysOf(priv)),
  signature: sign(priv, addressKeyMessage(owned, publicKeysOf(priv))),
  privateKeys: await encryptJSON(mailKey, keysToJSON(priv), AAD.addressPrivateKeys(owned)),
  plaintext: keysToJSON(priv),
}

writeFileSync(new URL('vsm-vectors.json', out), JSON.stringify({
  about: 'VaultSpec Mail format v1 vectors, made by web/scripts/vectors.ts. Every app must open these and get the plaintext back.',
  aad: {
    messageKey: AAD.messageKey(messageId, keyId), body: AAD.body(messageId), summary: AAD.summary(messageId),
    state: AAD.state(messageId), addressPrivateKeys: AAD.addressPrivateKeys('asha@vaultspecmail.com'), settings: AAD.settings(userId),
  },
  addressKey: { address: 'Asha@VaultSpecMail.com', publicKeys: { xwing: hex(publicKeysOf(priv).xwing), ed25519: hex(publicKeysOf(priv).ed25519), mldsa65: hex(publicKeysOf(priv).mldsa65) }, message: hex(addressKeyMessage('Asha@VaultSpecMail.com', publicKeysOf(priv))) },
  addressKeys,
  messageId, keyId, userId,
  xwingSeed: hex(seed), messageKey: hex(messageKey), wrapped,
  summary: { plaintext: summary, envelope: await encryptSummary(messageKey, summary, messageId) },
  body: { plaintext: hex(raw), blob: b64(body) },
  state: { plaintext: state, envelope: await seal(messageKey, utf8(JSON.stringify(state)), AAD.state(messageId)) },
  settings: { key: hex(settingsKey), plaintext: settings, envelope: await seal(settingsKey, utf8(JSON.stringify(settings)), AAD.settings(userId)) },
}, null, 2) + '\n')

// ─── Sorter ──────────────────────────────────────────────────────────────────
const mail = sampleMail().map((m) => ({ id: m.id, from: m.from, subject: m.subject, listUnsubscribe: !!m.listUnsubscribe, sectionOverride: m.sectionOverride ?? null }))
const you = (r: Omit<Rule, 'source' | 'enabled'>): Rule => ({ ...r, source: 'you', enabled: true })
const ruleSets: Record<string, Rule[]> = {
  defaults: DEFAULT_RULES,
  none: [],
  allOff: DEFAULT_RULES.map((r) => ({ ...r, enabled: false })),
  senderRule: addRule(DEFAULT_RULES, you({ id: 'x', kind: 'sender', value: 'no-reply@razorpay.com', sectionId: 'work' })),
  domainRule: addRule(DEFAULT_RULES, you({ id: 'a', kind: 'domain', value: 'acme.in', sectionId: 'primary' })),
  subjectRule: addRule(DEFAULT_RULES, you({ id: 's', kind: 'subject', value: 'BOOKING', sectionId: 'newsletters' })),
  deletedSection: [you({ id: 'g', kind: 'domain', value: 'goindigo.in', sectionId: 'travel' })],
}
const cases = Object.entries(ruleSets).flatMap(([set, rules]) => [
  ...mail.map((m) => ({ set, message: m.id, ...classify(sampleMail().find((x) => x.id === m.id)!, rules, DEFAULT_SECTIONS, CONTACTS) })),
  { set, message: mail[0].id, override: 'work', ...classify({ ...sampleMail()[0], sectionOverride: 'work' }, rules, DEFAULT_SECTIONS, CONTACTS) },
])
writeFileSync(new URL('sorter-vectors.json', out), JSON.stringify({
  about: 'On-device sorting vectors, made by web/scripts/vectors.ts from web/src/sorter.ts and the sample mail.',
  sections: DEFAULT_SECTIONS, contacts: CONTACTS, ruleSets, mail, cases,
  addRule: { before: DEFAULT_RULES, add: ruleSets.domainRule[0], after: ruleSets.domainRule },
}, null, 2) + '\n')
console.log('wrote', cases.length, 'sorter cases')

// ─── Sample mail (the "look around" inbox), with dates as minutes before now ─
const now = Date.now()
writeFileSync(new URL('sample-mail.json', out), JSON.stringify({
  about: 'The sample inbox from web/src/data.ts. Every name, address and amount is made up.',
  me: { name: 'Asha Verma', email: 'asha@vaultspecmail.com' },
  contacts: CONTACTS, rules: DEFAULT_RULES,
  messages: sampleMail().map(({ date, ...m }) => ({ ...m, minutesAgo: Math.round((now - Date.parse(date)) / 60000) })),
}, null, 2) + '\n')
