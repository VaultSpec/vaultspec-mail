import { useEffect, useState } from 'react'
import { AtSign, Check, Compass, Globe, KeyRound, Menu, Monitor, Moon, Plus, ShieldCheck, Sun } from 'lucide-react'
import { DOMAINS, type Account, type Address, type Domain, type NameStatus } from '../account'
import type { State } from '../store'

export type SettingsTab = 'account' | 'addresses' | 'domains' | 'appearance' | 'security'

/** What the Settings page needs from the account: the signed-in mailbox, or a stand-in for the sample mailbox. */
export interface AccountOps {
  accountNow(): Promise<Account>
  checkName(name: string): Promise<NameStatus>
  addAddress(name: string, domain: Domain): Promise<Address[]>
  setMainAddress(id: string): Promise<Address[]>
  turnOffAddress(id: string): Promise<Address[]>
  changePassword(current: string, next: string): Promise<void>
  setRecoveryEmail(password: string, email: string): Promise<void>
  verifyRecoveryEmail(code: string): Promise<Account>
}

const TABS: [SettingsTab, string][] = [['account', 'Account'], ['addresses', 'Addresses'], ['domains', 'Domains'], ['appearance', 'Appearance'], ['security', 'Security']]
const FREE_EXTRA_ALIASES = 1
const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.')
const local = (address: string) => address.slice(0, address.lastIndexOf('@'))

export function Settings({ ops, sample, tab, setTab, theme, setTheme, openDrawer, notify, onTour }: {
  ops: AccountOps
  sample: boolean
  tab: SettingsTab
  setTab: (t: SettingsTab) => void
  theme: State['theme']
  setTheme: (t: State['theme']) => void
  openDrawer: () => void
  notify: (text: string) => void
  /** Plays the guided look around the mailbox again */
  onTour: () => void
}) {
  const [account, setAccount] = useState<Account | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { ops.accountNow().then(setAccount, (e) => setError(message(e))) }, [ops])
  const setAddresses = (addresses: Address[]) => setAccount((a) => (a ? { ...a, addresses } : a))

  return (
    <main className="page">
      <div className="page-in">
        <div className="list-title" style={{ gap: 6 }}>
          <button className="icon-btn drawer-btn" aria-label="Open mailboxes" onClick={openDrawer}><Menu size={18} /></button>
          <h1>Settings</h1>
          {sample && <span className="sample-tag">Sample account</span>}
        </div>
        <p className="lede">Your VaultSpec account is the same in Mail, Pass and Drive. Changes here apply to all of them.</p>
        <div className="tabs" role="tablist" aria-label="Settings">
          {TABS.map(([id, label]) => <button key={id} role="tab" className="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}
        </div>
        {error && <p className="alert danger" role="alert">{error}</p>}
        {tab === 'appearance' ? <Appearance theme={theme} setTheme={setTheme} onTour={onTour} />
          : !account ? (!error && <p className="muted">Loading your account…</p>)
            : tab === 'account' ? <AccountTab account={account} ops={ops} setAccount={setAccount} notify={notify} />
              : tab === 'addresses' ? <Addresses account={account} ops={ops} setAddresses={setAddresses} notify={notify} />
                : tab === 'domains' ? <Domains />
                  : <Security account={account} ops={ops} notify={notify} />}
      </div>
    </main>
  )
}

function AccountTab({ account, ops, setAccount, notify }: { account: Account; ops: AccountOps; setAccount: (a: Account) => void; notify: (t: string) => void }) {
  const main = account.addresses.find((a) => a.main)?.address
  const [step, setStep] = useState<'idle' | 'email' | 'code'>('idle')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(''); try { await fn() } catch (e) { setError(message(e)) } finally { setBusy(false) } }
  const rec = account.recoveryEmail

  return (
    <>
      <section className="group" aria-labelledby="s-account">
        <h2 className="group-h" id="s-account"><AtSign size={14} />Your account</h2>
        <div className="line"><div className="main"><b>Username</b><small>Chosen once; it can't be changed or used by anyone else.</small></div><span className="val">{account.username ?? 'Not chosen yet'}</span></div>
        <div className="line"><div className="main"><b>Main address</b><small>Mail you write is sent from it unless you pick another. Change it in Addresses.</small></div><span className="val">{main ?? '—'}</span></div>
      </section>

      <section className="group" aria-labelledby="s-recovery">
        <h2 className="group-h" id="s-recovery"><KeyRound size={14} />Getting back in</h2>
        <div className="line"><div className="main"><b>Recovery key</b><small>Shown once when you made your account. With it you can choose a new password if you forget yours; VaultSpec never sees it.</small></div></div>
        <div className="line">
          <div className="main">
            <b>Recovery email</b>
            <small>{rec ? `${rec.address} · ${rec.verified ? 'confirmed' : 'not confirmed yet'}` : 'None. With one, using your recovery key also needs a code sent there.'}</small>
          </div>
          {step === 'idle' && <button className="btn btn-secondary btn-sm" onClick={() => setStep('email')}>{rec ? 'Change' : 'Add'}</button>}
        </div>
        {step === 'email' && (
          <form className="form" onSubmit={(e) => { e.preventDefault(); run(async () => { await ops.setRecoveryEmail(password, email.trim()); setPassword(''); setStep('code') }) }}>
            <label className="field"><span>Email address outside VaultSpec</span><input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="field"><span>Your password</span><input className="input" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <div className="r"><button className="btn btn-primary btn-sm" disabled={busy}>Send a code</button><button type="button" className="btn btn-secondary btn-sm" onClick={() => { setStep('idle'); setError('') }}>Cancel</button></div>
          </form>
        )}
        {step === 'code' && (
          <form className="form" onSubmit={(e) => { e.preventDefault(); run(async () => { setAccount(await ops.verifyRecoveryEmail(code.trim())); setCode(''); setStep('idle'); notify('Recovery email confirmed') }) }}>
            <label className="field"><span>Code sent to {email}</span><input className="input" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} /></label>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <div className="r"><button className="btn btn-primary btn-sm" disabled={busy}>Confirm</button><button type="button" className="btn btn-secondary btn-sm" onClick={() => { setStep('idle'); setError('') }}>Cancel</button></div>
          </form>
        )}
        <div className="line"><div className="main"><b>Emails from VaultSpec</b><small>Notices about your account, like a new sign-in or a password change, go to your main address and your recovery email. Codes for getting back in go only to your recovery email, because you can't open your inbox when you're locked out.</small></div></div>
      </section>
    </>
  )
}

function Addresses({ account, ops, setAddresses, notify }: { account: Account; ops: AccountOps; setAddresses: (a: Address[]) => void; notify: (t: string) => void }) {
  const username = (account.username ?? '').toLowerCase()
  const isOwn = (a: Address) => local(a.address).toLowerCase() === username
  const extrasUsed = account.addresses.filter((a) => a.active && !isOwn(a)).length
  const sorted = [...account.addresses].sort((a, b) => Number(b.main) - Number(a.main) || Number(b.active) - Number(a.active) || Number(!isOwn(a)) - Number(!isOwn(b)) || a.address.localeCompare(b.address))
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const act = async (key: string, fn: () => Promise<Address[]>, done: string) => {
    setBusy(key); setError('')
    try { setAddresses(await fn()); notify(done) } catch (e) { setError(message(e)) } finally { setBusy(null) }
  }
  const required = (a: Address) => a.main || (isOwn(a) && a.address.endsWith('@vaultspecmail.com'))

  return (
    <>
      <section className="group" aria-labelledby="s-addresses">
        <h2 className="group-h" id="s-addresses"><AtSign size={14} />Your addresses</h2>
        {sorted.map((a) => (
          <div className={`line${a.active ? '' : ' off'}`} key={a.id}>
            <div className="main">
              <b>{a.address}</b>
              <small>{a.main ? 'Main address' : !a.active ? 'Off. Mail to it is refused; the name stays yours.' : isOwn(a) ? 'Your username on the other domain' : 'Alias'}</small>
            </div>
            {a.main ? <span className="src">Main</span> : a.active ? (
              <>
                <button className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => act(a.id + 'main', () => ops.setMainAddress(a.id), `${a.address} is your main address`)}>Make main</button>
                {!required(a) && <button className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => act(a.id + 'off', () => ops.turnOffAddress(a.id), `${a.address} is off`)}>Turn off</button>}
              </>
            ) : (
              <button className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => act(a.id + 'on', () => ops.addAddress(local(a.address), a.address.slice(a.address.lastIndexOf('@') + 1) as Domain), `${a.address} is on again`)}>Turn on</button>
            )}
          </div>
        ))}
        {error && <p className="auth-error line-error" role="alert">{error}</p>}
        <AddAlias ops={ops} used={extrasUsed} onAdded={(list, address) => { setAddresses(list); notify(`${address} is ready`) }} />
      </section>
      <p className="note"><ShieldCheck size={14} /><span>Each address gets its own post-quantum keys, made on this device the moment it's added. Mail to an address is accepted once its keys exist.</span></p>
    </>
  )
}

function AddAlias({ ops, used, onAdded }: { ops: AccountOps; used: number; onAdded: (list: Address[], address: string) => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [domain, setDomain] = useState<Domain>('vaultspec.me')
  const [status, setStatus] = useState<NameStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const full = used >= FREE_EXTRA_ALIASES

  useEffect(() => {
    setStatus(null)
    const n = name.trim()
    if (n.length < 3) return
    const t = setTimeout(() => ops.checkName(n).then(setStatus, () => setStatus(null)), 350)
    return () => clearTimeout(t)
  }, [name, ops])

  const hint = !status ? null
    : status.status === 'available' ? { ok: true, text: `${status.name}@${domain} is free` }
      : status.status === 'taken' ? { ok: false, text: 'That name is taken.' }
        : { ok: false, text: status.status === 'reserved' ? 'That name is reserved.' : "That name can't be used." }

  return (
    <div className="form add-alias">
      <div className="r" style={{ justifyContent: 'space-between' }}>
        <span className="muted">{used} of {FREE_EXTRA_ALIASES} alias with another name used on the free plan</span>
        {!open && <button className="btn btn-secondary btn-sm" disabled={full} onClick={() => setOpen(true)}><Plus size={14} />Add an alias</button>}
      </div>
      {full && !open && <p className="field-hint">Turn your alias off to add a different one. Paid plans include more aliases and your own domain.</p>}
      {open && (
        <form onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setError('')
          try { const n = name.trim(); onAdded(await ops.addAddress(n, domain), `${n}@${domain}`); setName(''); setOpen(false) } catch (err) { setError(message(err)) } finally { setBusy(false) }
        }}>
          <div className="name-field">
            <input className="input" aria-label="Alias name" autoFocus autoCapitalize="none" spellCheck={false} placeholder="shop.asha" value={name} onChange={(e) => setName(e.target.value)} />
            <span className="name-at">@</span>
            <select className="input" aria-label="Domain" value={domain} onChange={(e) => setDomain(e.target.value as Domain)}>
              {DOMAINS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          {hint && <p className={`field-hint ${hint.ok ? 'ok' : 'bad'}`}>{hint.text}</p>}
          <p className="field-hint">Once added, the name is yours for good, even if you turn the alias off.</p>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <div className="r" style={{ marginTop: 10 }}>
            <button className="btn btn-primary btn-sm" disabled={busy || status?.status !== 'available'}>Add alias</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setOpen(false); setError('') }}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  )
}

function Domains() {
  return (
    <section className="group" aria-labelledby="s-domains">
      <h2 className="group-h" id="s-domains"><Globe size={14} />Your own domain</h2>
      <div className="line">
        <div className="main">
          <b>Mail at a domain you own, like you@yourname.com</b>
          <small>Comes with paid and Business plans. You add the domain here, copy a few DNS records to where it's registered, and VaultSpec checks each one before any mail is accepted.</small>
        </div>
        <span className="src">Paid plans</span>
      </div>
    </section>
  )
}

function Appearance({ theme, setTheme, onTour }: { theme: State['theme']; setTheme: (t: State['theme']) => void; onTour: () => void }) {
  const options: [State['theme'], typeof Sun, string, string][] = [
    ['system', Monitor, 'Match this device', 'Light by day, dark at night, as your device is set'],
    ['light', Sun, 'Light', 'Paper and navy ink'],
    ['dark', Moon, 'Dark', 'Navy paper, for low light'],
  ]
  return (
    <>
    <section className="group" aria-labelledby="s-theme">
      <h2 className="group-h" id="s-theme">Theme</h2>
      <div role="radiogroup" aria-labelledby="s-theme">
        {options.map(([t, Icon, label, desc]) => (
          <button key={t} role="radio" aria-checked={theme === t} className="line choice" onClick={() => setTheme(t)}>
            <Icon size={16} className="faint" />
            <span className="main"><b>{label}</b><small>{desc}</small></span>
            {theme === t && <Check size={16} />}
          </button>
        ))}
      </div>
    </section>
    <section className="group" aria-labelledby="s-tour">
      <h2 className="group-h" id="s-tour">Getting around</h2>
      <button className="line choice" onClick={onTour}>
        <Compass size={16} className="faint" />
        <span className="main"><b>Show the tour again</b><small>A short look at sections, sealed mail, the envelope header and sorting</small></span>
      </button>
    </section>
    </>
  )
}

function Security({ account, ops, notify }: { account: Account; ops: AccountOps; notify: (t: string) => void }) {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const tf = account.twoFactor
  const short = next.length > 0 && next.length < 10
  const mismatch = again.length > 0 && again !== next

  return (
    <>
      <section className="group" aria-labelledby="s-password">
        <h2 className="group-h" id="s-password"><KeyRound size={14} />Password</h2>
        <div className="line">
          <div className="main"><b>Change your password</b><small>Your mail and keys stay as they are. Every other device is signed out and needs the new password.</small></div>
          {!open && <button className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>Change</button>}
        </div>
        {open && (
          <form className="form" onSubmit={async (e) => {
            e.preventDefault(); if (short || mismatch) return
            setBusy(true); setError('')
            try { await ops.changePassword(current, next); setCurrent(''); setNext(''); setAgain(''); setOpen(false); notify('Password changed. Other devices are signed out.') } catch (err) { setError(message(err)) } finally { setBusy(false) }
          }}>
            <label className="field"><span>Current password</span><input className="input" type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
            <label className="field"><span>New password</span><input className="input" type="password" required autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></label>
            {short && <p className="field-hint bad">Use at least 10 characters.</p>}
            <label className="field"><span>New password again</span><input className="input" type="password" required autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></label>
            {mismatch && <p className="field-hint bad">The two don't match.</p>}
            {error && <p className="auth-error" role="alert">{error}</p>}
            <div className="r"><button className="btn btn-primary btn-sm" disabled={busy || short || mismatch}>Change password</button><button type="button" className="btn btn-secondary btn-sm" onClick={() => { setOpen(false); setError('') }}>Cancel</button></div>
          </form>
        )}
      </section>
      <section className="group" aria-labelledby="s-twostep">
        <h2 className="group-h" id="s-twostep"><ShieldCheck size={14} />Two-step sign-in</h2>
        <div className="line">
          <div className="main">
            <b>{tf.totp ? 'On' : 'Off'}</b>
            <small>{tf.totp
              ? `Signing in asks for a code from your authenticator app. ${tf.recoveryCodesLeft} backup code${tf.recoveryCodesLeft === 1 ? '' : 's'} left.`
              : 'Turn it on in VaultSpec Pass or Authenticator: signing in will then also ask for a code from your phone.'}</small>
          </div>
          <span className={`src${tf.totp ? ' on' : ''}`}>{tf.totp ? 'On' : 'Off'}</span>
        </div>
      </section>
    </>
  )
}

/** The sample mailbox's account: everything happens in this tab and nothing reaches VaultSpec. */
export function sampleAccount(): AccountOps {
  let n = 0
  const id = () => `sample-${++n}`
  let account: Account = {
    id: 'sample', version: 2, username: 'asha', recoveryEmail: null, passwordSlot: null, identityPublic: null, identityPrivate: null, productKeys: {},
    twoFactor: { totp: false, recoveryCodesLeft: 0, approvers: 0 },
    addresses: [
      { id: id(), address: 'asha@vaultspecmail.com', active: true, main: true },
      { id: id(), address: 'asha@vaultspec.me', active: true, main: false },
    ],
  }
  const taken = new Set(['ananya', 'karthik', 'priya', 'papa', 'meera', 'rohan', 'support', 'admin'])
  const wait = () => new Promise((r) => setTimeout(r, 250))
  const set = (addresses: Address[]) => { account = { ...account, addresses }; return addresses }
  return {
    async accountNow() { await wait(); return account },
    async checkName(name) {
      const n = name.trim().toLowerCase()
      if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(n)) return { status: 'invalid', problem: 'bad_character' } as NameStatus
      return taken.has(n) ? { status: 'taken' } : { status: 'available', name: n }
    },
    async addAddress(name, domain) {
      await wait()
      const address = `${name.trim().toLowerCase()}@${domain}`
      const existing = account.addresses.find((a) => a.address === address)
      if (!existing && !address.startsWith('asha@') && account.addresses.filter((a) => a.active && !a.address.startsWith('asha@')).length >= FREE_EXTRA_ALIASES) {
        throw new Error('Your plan includes one alias with another name.')
      }
      return set(existing ? account.addresses.map((a) => (a === existing ? { ...a, active: true } : a)) : [...account.addresses, { id: id(), address, active: true, main: false }])
    },
    async setMainAddress(target) { await wait(); return set(account.addresses.map((a) => ({ ...a, main: a.id === target }))) },
    async turnOffAddress(target) { await wait(); return set(account.addresses.map((a) => (a.id === target ? { ...a, active: false } : a))) },
    async changePassword() { await wait(); throw new Error('The sample account has no password. Sign in to change yours.') },
    async setRecoveryEmail() { await wait(); throw new Error('The sample account sends no email. Sign in to add a recovery email.') },
    async verifyRecoveryEmail() { await wait(); return account },
  }
}
