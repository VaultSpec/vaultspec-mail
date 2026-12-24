// A signed-in mailbox on this device: the account's Mail key, the address keys it opens, and everything that is
// encrypted or decrypted here. The server only ever sees ciphertext.
import { AccountError, type Account, type Address, type Domain, type Session, type SignedIn } from '../account'
import { AAD, addressKeyMessage, buildMime, decryptBody, decryptSummary, newMessageId, outgoingSummary, sealCopy, unwrapMessageKey, type Outgoing, type Summary, type WrappedMessageKey } from '../crypto/vsm'
import { b64, decryptJSON, encryptJSON, keysFromJSON, keysToJSON, publicKeysOf, random, sign, unb64, verify, type Envelope, type KeysJSON, type PrivateKeys } from '../crypto/vsp'
import type { Folder, Message, Person, Rule, Section } from '../sorter'
import { accounts, MailApi } from './api'
import { readMime } from './mime'
import { setIdentity } from '../data'

const STORE = 'vaultspec-mail-session'

interface AddressKey { id: string; address: string; priv: PrivateKeys; active: boolean }
type Who = Pick<Account, 'id' | 'username' | 'addresses'>

/** Per-message choices, sealed with that message's key. */
export interface MessageState { read: boolean; starred: boolean; folder: Folder; section: string | null }
export interface Settings { sections: Section[]; rules: Rule[] }

interface Row {
  id: string; seq: number; deleted: boolean; receivedAt?: string; size?: number
  wrappedKeys?: WrappedMessageKey[]; summary?: Envelope; state?: Envelope | null
  kind?: 'inbox' | 'sent' | 'draft'; sentFrom?: string | null
}

const SPAM_ACTIONS = new Set(['reject', 'add header', 'rewrite subject'])
const VAULTSPEC = /@(vaultspecmail\.com|vaultspec\.me)$/i

export class SendError extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** What Compose hands over. */
export interface Compose {
  from: string; to: Person[]; cc?: Person[]; subject: string; text: string
  inReplyTo?: string | null; references?: string[]; files?: File[]
}
const person = (p: { name: string; address: string }): Person => ({ name: p.name || p.address, email: p.address })

/** Keeps the name and addresses the app shows in step with the account. */
function setIdentityFrom(live: Live) { setIdentity(live.account.username ?? live.addresses[0] ?? '', live.addresses) }

export const stateOf = (m: Message): MessageState => ({ read: !m.unread, starred: m.starred, folder: m.folder, section: m.sectionOverride ?? null })

export interface Storage { used: number; limit: number; drive: number; mail: number; plan: string; fullSince: string | null; mailBouncesFrom: string | null }

export class Live {
  readonly api: MailApi
  private keys = new Map<string, AddressKey>()
  private messageKeys = new Map<string, Uint8Array>()
  /** What the server holds for each message's state and for settings, to send only real changes. */
  readonly remoteState = new Map<string, string>()
  remoteSettings = ''
  private settingsVersion = 0
  private cursor = 0

  private constructor(public session: Session, public account: Who, private mailKey: Uint8Array) {
    this.api = new MailApi(() => this.session, (s) => { this.session = s; this.save() })
  }

  /** Storage shared with Drive (Drive keeps the number). Null when it can't be checked right now. */
  async storage(): Promise<Storage | null> {
    try { return await this.api.json<Storage>('GET', '/v1/storage') } catch { return null }
  }

  get addresses() { return this.account.addresses.filter((a) => a.active).sort((a, b) => Number(b.main) - Number(a.main)).map((a) => a.address) }

  /** After sign-in: open (or create, the first time) the account's Mail key, then make sure every address has keys. */
  static async start(signedIn: SignedIn): Promise<Live> {
    let mailKey = accounts.openProductKey(signedIn, 'mail')
    let account = signedIn.account
    if (!mailKey) {
      mailKey = random(32)
      account = await accounts.setProductKey(signedIn, 'mail', mailKey)
    }
    const live = new Live(signedIn.session, { id: account.id, username: account.username, addresses: account.addresses }, mailKey)
    await live.loadKeys()
    await live.ensureAddressKeys()
    live.save()
    return live
  }

  /** The same tab after a reload. Gone when the tab closes. */
  static async resume(): Promise<Live | null> {
    const saved = sessionStorage.getItem(STORE)
    if (!saved) return null
    try {
      const s = JSON.parse(saved) as { session: Session; account: Who; mailKey: string }
      const live = new Live(s.session, s.account, unb64(s.mailKey))
      await live.loadKeys()
      return live
    } catch {
      sessionStorage.removeItem(STORE)
      return null
    }
  }

  private save() {
    sessionStorage.setItem(STORE, JSON.stringify({ session: this.session, account: this.account, mailKey: b64(this.mailKey) }))
  }

  // ----- account settings (Settings page). Cloud calls with this session, renewed once if it expired.

  private async cloud<T>(call: (s: Session) => Promise<T>): Promise<T> {
    try {
      return await call(this.session)
    } catch (e) {
      if (!(e instanceof AccountError) || e.status !== 401 || e.code === 'login_failed') throw e
      this.session = await accounts.refresh(this.session)
      this.save()
      return call(this.session)
    }
  }

  /** The whole account as Cloud has it now (addresses, recovery email, two-step state). */
  async accountNow(): Promise<Account> {
    const a = await this.cloud((s) => accounts.getAccount(s))
    this.setAddresses(a.addresses)
    return a
  }

  /** New address list from Cloud: keep it, and make keys for any new active address so its mail is accepted. */
  private async setAddresses(addresses: Address[]) {
    this.account = { ...this.account, addresses }
    setIdentityFrom(this)
    this.save()
    // The address is on the account either way; if its keys can't be made right now, try once more shortly
    try { await this.ensureAddressKeys() } catch { setTimeout(() => { this.ensureAddressKeys().catch(() => {}) }, 35_000) }
    await this.retireOffAddresses()
  }

  /** Addresses off on Cloud whose keys still take mail here (a turn-off that didn't reach the Mail server): stop them. */
  private async retireOffAddresses() {
    const off = new Set(this.account.addresses.filter((a) => !a.active).map((a) => a.address))
    const stale = new Set([...this.keys.values()].filter((k) => k.active && off.has(k.address)).map((k) => k.address))
    for (const address of stale) {
      try {
        await this.api.json('POST', `/v1/addresses/${encodeURIComponent(address)}/off`)
        for (const k of this.keys.values()) if (k.address === address) k.active = false
      } catch { /* tried again next time Settings opens */ }
    }
  }

  async addAddress(name: string, domain: Domain) { await this.setAddresses(await this.cloud((s) => accounts.addAddress(s, name, domain))); return this.account.addresses }
  async setMainAddress(id: string) { await this.setAddresses(await this.cloud((s) => accounts.setMainAddress(s, id))); return this.account.addresses }
  async turnOffAddress(id: string) {
    // setAddresses then tells the Mail server to stop taking mail for it; its old keys stay, so mail already here opens
    await this.setAddresses(await this.cloud((s) => accounts.turnOffAddress(s, id)))
    return this.account.addresses
  }
  checkName(name: string) { return accounts.checkName(name) }

  /** Signs every other device out; this one gets a new session. */
  async changePassword(current: string, next: string) {
    const account = await this.cloud((s) => accounts.getAccount(s))
    this.session = await accounts.changePassword({ session: this.session, account }, current, next)
    this.save()
  }
  setRecoveryEmail(password: string, email: string) { return this.cloud((s) => accounts.setRecoveryEmail(s, password, email)) }
  verifyRecoveryEmail(code: string) { return this.cloud((s) => accounts.verifyRecoveryEmail(s, code)) }
  async deleteAccount(password: string) {
    await this.cloud((s) => accounts.deleteAccount(s, password))
    sessionStorage.removeItem(STORE)
    this.mailKey.fill(0)
  }

  async signOut() {
    sessionStorage.removeItem(STORE)
    this.mailKey.fill(0)
    await accounts.signOut(this.session).catch(() => {})
  }

  private async loadKeys() {
    const { keys } = await this.api.json<{ keys: { id: string; address: string; privateKeys: Envelope; active: boolean }[] }>('GET', '/v1/keys')
    for (const k of keys) {
      const json = await decryptJSON<KeysJSON>(this.mailKey, k.privateKeys, AAD.addressPrivateKeys(k.address))
      this.keys.set(k.id, { id: k.id, address: k.address, priv: keysFromJSON(json), active: k.active })
    }
  }

  private async ensureAddressKeys() {
    for (const address of this.addresses) {
      if ([...this.keys.values()].some((k) => k.address === address && k.active)) continue
      const priv: PrivateKeys = { xwing: random(32), ed25519: random(32), mldsa65: random(32) }
      const pub = publicKeysOf(priv)
      const res = await this.api.json<{ id: string }>('PUT', `/v1/addresses/${encodeURIComponent(address)}/key`, {
        publicKeys: keysToJSON(pub),
        signature: sign(priv, addressKeyMessage(address, pub)),
        privateKeys: await encryptJSON(this.mailKey, keysToJSON(priv), AAD.addressPrivateKeys(address)),
      })
      this.keys.set(res.id, { id: res.id, address, priv, active: true })
    }
  }

  private async messageKey(row: Row): Promise<Uint8Array> {
    const known = this.messageKeys.get(row.id)
    if (known) return known
    const wrap = row.wrappedKeys?.find((w) => this.keys.has(w.keyId))
    if (!wrap) throw new Error('No key on this account opens this message')
    const key = await unwrapMessageKey(this.keys.get(wrap.keyId)!.priv.xwing, wrap, row.id)
    this.messageKeys.set(row.id, key)
    return key
  }

  private toMessage(row: Row, s: Summary, st: MessageState | null): Message {
    const spam = s.spam.action != null && SPAM_ACTIONS.has(s.spam.action)
    // From another VaultSpec account: the server vouches for the sending address, whatever the message claims
    const from = s.from ? person(s.from) : { name: 'Unknown sender', email: '' }
    if (row.sentFrom && from.email.toLowerCase() !== row.sentFrom) { from.email = row.sentFrom; from.name = row.sentFrom }
    return {
      id: row.id,
      from,
      to: s.to.map(person),
      subject: s.subject || '(No subject)',
      body: s.preview ? [s.preview] : [],
      attachments: Array.from({ length: s.attachments }, () => ({ name: 'Attachment', size: '' })),
      date: s.date ?? row.receivedAt ?? new Date().toISOString(),
      unread: st ? !st.read : true,
      starred: st?.starred ?? false,
      folder: st?.folder ?? (row.kind === 'sent' ? 'sent' : row.kind === 'draft' ? 'drafts' : spam ? 'spam' : 'inbox'),
      messageId: s.messageId,
      inReplyTo: s.inReplyTo,
      references: s.references,
      auth: s.auth ?? null,
      bounce: s.bounce ?? null,
      kind: row.kind ?? 'inbox',
      sectionOverride: st?.section ?? undefined,
      e2e: !!row.sentFrom,
      listUnsubscribe: !!s.listUnsubscribe,
      remote: true,
    }
  }

  /** Everything new or changed since the last pull. */
  async pull(): Promise<{ upserts: Message[]; deletes: string[] }> {
    const upserts: Message[] = [], deletes: string[] = []
    for (;;) {
      const page = await this.api.json<{ messages: Row[]; cursor: number; more: boolean }>('GET', `/v1/messages?after=${this.cursor}&limit=200`)
      for (const row of page.messages) {
        if (row.deleted) { deletes.push(row.id); this.remoteState.delete(row.id); this.messageKeys.delete(row.id); continue }
        try {
          const key = await this.messageKey(row)
          const summary = await decryptSummary(key, row.summary!, row.id)
          const st = row.state ? await decryptJSON<MessageState>(key, row.state, AAD.state(row.id)) : null
          const m = this.toMessage(row, summary, st)
          this.remoteState.set(m.id, JSON.stringify(stateOf(m)))
          upserts.push(m)
        } catch (e) {
          console.warn('Skipped a message this device cannot open', row.id, e)
        }
      }
      this.cursor = page.cursor
      if (!page.more) return { upserts, deletes }
    }
  }

  /** The whole message, decrypted and read here. */
  async body(id: string): Promise<Partial<Message>> {
    const key = this.messageKeys.get(id)
    if (!key) throw new Error('Message key not loaded')
    const raw = await decryptBody(key, await this.api.bytes(`/v1/messages/${id}/body`), id)
    return readMime(raw)
  }

  async saveState(m: Message) {
    const key = this.messageKeys.get(m.id)
    if (!key) return
    const st = stateOf(m)
    this.remoteState.set(m.id, JSON.stringify(st))
    await this.api.json('PUT', `/v1/messages/${m.id}/state`, { state: await encryptJSON(key, st, AAD.state(m.id)) })
  }

  async remove(id: string) {
    if (!this.remoteState.has(id)) return
    this.remoteState.delete(id)
    await this.api.json('DELETE', `/v1/messages/${id}`)
    this.messageKeys.delete(id)
  }

  async loadSettings(): Promise<Settings | null> {
    const r = await this.api.json<{ settings: Envelope | null; version: number }>('GET', '/v1/settings')
    this.settingsVersion = r.version
    if (!r.settings) return null
    const s = await decryptJSON<Settings>(this.mailKey, r.settings, AAD.settings(this.account.id))
    this.remoteSettings = JSON.stringify(s)
    return s
  }

  /** Saves sorting settings. If another device saved first, this device's copy wins (they're whole-list edits). */
  async saveSettings(s: Settings) {
    const json = JSON.stringify(s)
    this.remoteSettings = json
    const settings = await encryptJSON(this.mailKey, s, AAD.settings(this.account.id))
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await this.api.json<{ version: number }>('PUT', '/v1/settings', { settings, version: this.settingsVersion })
        this.settingsVersion = r.version
        return
      } catch (e) {
        if ((e as { status?: number }).status !== 409) throw e
        this.settingsVersion = (await this.api.json<{ version: number }>('GET', '/v1/settings')).version
      }
    }
  }

  /**
   * Sends from one of this account's addresses. VaultSpec recipients get a copy encrypted here to their published
   * key (the server never reads it); outside recipients get the message through the relay. Either way a copy
   * encrypted to your own key goes to Sent.
   */
  private async outgoing(input: Compose): Promise<{ m: Outgoing; raw: Uint8Array }> {
    const from = input.from.toLowerCase()
    const attachments = []
    for (const f of input.files ?? []) attachments.push({ name: f.name, type: f.type, data: new Uint8Array(await f.arrayBuffer()) })
    const m: Outgoing = {
      from: { name: this.account.username ?? '', address: from },
      to: input.to.map((p) => ({ name: p.name === p.email ? '' : p.name, address: p.email.trim() })),
      cc: (input.cc ?? []).map((p) => ({ name: p.name === p.email ? '' : p.name, address: p.email.trim() })),
      subject: input.subject, text: input.text, date: new Date(), messageId: newMessageId(from),
      inReplyTo: input.inReplyTo ?? null, references: input.references ?? [], attachments,
    }
    return { m, raw: buildMime(m) }
  }

  private ownKey(address: string) {
    const k = [...this.keys.values()].find((x) => x.address === address.toLowerCase() && x.active)
    if (!k) throw new SendError('This address has no key on this device yet.')
    return { id: k.id, xwing: publicKeysOf(k.priv).xwing }
  }

  /** Whether a message id is a draft already kept on the server (so a save replaces it and sending deletes it). */
  isRemoteDraft(id: string) { return this.remoteState.has(id) && UUID.test(id) }

  /** Saves a draft, encrypted to your own key. Returns its id: the same on every save. */
  async saveDraft(input: Compose & { id?: string }): Promise<string> {
    const id = input.id && UUID.test(input.id) ? input.id : crypto.randomUUID()
    const { m, raw } = await this.outgoing(input)
    const state: MessageState = { read: true, starred: false, folder: 'drafts', section: null }
    const c = await sealCopy(raw, outgoingSummary(m, raw, []), [this.ownKey(m.from.address)], 'draft', state, id)
    await this.api.json('PUT', `/v1/drafts/${id}`, { wrappedKeys: c.wrappedKeys, summary: c.summary, body: c.body, state: c.state })
    return id
  }

  async send(input: Compose & { draftId?: string | null }) {
    const from = input.from.toLowerCase()
    const own = this.ownKey(from)
    const all = [...input.to, ...(input.cc ?? [])].map((p) => p.email.trim().toLowerCase())
    if (!all.length) throw new SendError('Add someone to send to.')
    const { m, raw } = await this.outgoing(input)
    const internal = [...new Set(all.filter((a) => VAULTSPEC.test(a)))]
    const outside = [...new Set(all.filter((a) => !VAULTSPEC.test(a)))]

    const copies = []
    for (const address of internal) {
      let d: { id: string; publicKeys: KeysJSON; signature: { v: number; ed25519: string; mldsa65: string } }
      try { d = await this.api.json('GET', `/v1/directory?address=${encodeURIComponent(address)}`) }
      catch (e) { throw (e as { status?: number }).status === 404 ? new SendError(`${address} doesn’t exist.`) : e }
      const pub = { xwing: unb64(d.publicKeys.xwing), ed25519: unb64(d.publicKeys.ed25519), mldsa65: unb64(d.publicKeys.mldsa65) }
      if (!verify(pub, addressKeyMessage(address, pub), d.signature)) throw new SendError(`The key published for ${address} isn’t valid. Nothing was sent.`)
      copies.push(await sealCopy(raw, outgoingSummary(m, raw, [address]), [{ id: d.id, xwing: pub.xwing }], 'inbox'))
    }
    copies.push(await sealCopy(raw, outgoingSummary(m, raw, []), [own], 'sent',
      { read: true, starred: false, folder: 'sent', section: null } satisfies MessageState))

    await this.api.json('POST', '/v1/send', {
      draftId: input.draftId && this.isRemoteDraft(input.draftId) ? input.draftId : null,
      from,
      outside: outside.length ? { recipients: outside, raw: b64std(raw) } : null,
      copies,
    })
    return { endToEnd: outside.length === 0 }
  }
}

function b64std(bytes: Uint8Array) {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}
