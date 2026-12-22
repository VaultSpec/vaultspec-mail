import { useRef, useState } from 'react'
import { Lock, Minus, Paperclip, Send, X } from 'lucide-react'
import { isVaultSpec, type Message, type Person } from '../sorter'
import { ME, MY_ADDRESSES } from '../data'
import { uid } from '../store'

export interface Draft { id?: string; to: Person[]; subject: string; body: string; from?: string; inReplyTo?: string | null; references?: string[]; files?: File[] }

/** Attachments are encrypted with the message; this keeps one message (and its copies) a sensible size. */
const MAX_FILES_BYTES = 10 * 1024 * 1024
const mb = (n: number) => n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function Compose({ initial, onSend, onSaveDraft, onClose }: {
  initial: Draft
  onSend: (m: Message) => void
  onSaveDraft: (m: Message) => void
  onClose: () => void
}) {
  const [from, setFrom] = useState(initial.from || MY_ADDRESSES[0])
  const [to, setTo] = useState<Person[]>(initial.to)
  const [typing, setTyping] = useState('')
  const [subject, setSubject] = useState(initial.subject)
  const [body, setBody] = useState(initial.body)
  const [bad, setBad] = useState(false)
  const [files, setFiles] = useState<File[]>(initial.files ?? [])
  const [tooBig, setTooBig] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const id = useRef(initial.id || uid('m'))

  const pick = (list: FileList | null) => {
    if (!list) return
    const next = [...files, ...Array.from(list).filter((f) => !files.some((x) => x.name === f.name && x.size === f.size))]
    const total = next.reduce((n, f) => n + f.size, 0)
    setTooBig(total > MAX_FILES_BYTES)
    if (total <= MAX_FILES_BYTES) setFiles(next)
  }

  const add = (raw: string) => {
    const parts = raw.split(/[,\s;]+/).filter(Boolean)
    const ok = parts.filter((p) => EMAIL.test(p))
    setBad(parts.length > ok.length)
    if (ok.length) setTo((t) => [...t, ...ok.filter((e) => !t.some((x) => x.email === e)).map((e) => ({ name: e.split('@')[0], email: e }))])
    setTyping(parts.length > ok.length ? parts.filter((p) => !EMAIL.test(p)).join(' ') : '')
  }

  const all = typing && EMAIL.test(typing.trim()) ? [...to, { name: typing, email: typing.trim() }] : to
  const outside = all.filter((p) => !isVaultSpec(p.email))
  const build = (folder: 'sent' | 'drafts'): Message => ({
    id: id.current, from: { ...ME, email: from }, to: all, subject: subject.trim() || '(No subject)', body: body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean),
    date: new Date().toISOString(), unread: false, starred: false, folder, e2e: all.length > 0 && outside.length === 0,
    files, attachments: files.map((f) => ({ name: f.name, size: mb(f.size) })),
    inReplyTo: initial.inReplyTo ?? null, references: initial.references,
  })
  const send = () => { if (all.length) onSend(build('sent')) }
  const close = () => { if (to.length || subject.trim() || body.trim() || files.length) onSaveDraft(build('drafts')); onClose() }

  return (
    <section className="compose" role="dialog" aria-label="New message" onKeyDown={(e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send() }
      if (e.key === 'Escape') { e.stopPropagation(); close() }
    }}>
      <div className="compose-h">
        <span className="grow">{initial.subject ? initial.subject : 'New message'}</span>
        <button className="icon-btn" aria-label="Save draft and close" title="Save draft and close" onClick={close}><Minus size={17} /></button>
        <button className="icon-btn" aria-label="Discard" title="Discard" onClick={onClose}><X size={17} /></button>
      </div>
      <div className="cfield">
        <label htmlFor="c-from">From</label>
        <select id="c-from" value={from} onChange={(e) => setFrom(e.target.value)}>{MY_ADDRESSES.map((a) => <option key={a}>{a}</option>)}</select>
      </div>
      <div className="cfield">
        <label htmlFor="c-to">To</label>
        <div className="recips">
          {to.map((p) => (
            <span key={p.email} className={`recip${isVaultSpec(p.email) ? ' e2e' : ''}`} title={isVaultSpec(p.email) ? 'VaultSpec address: end-to-end encrypted' : 'Outside VaultSpec: sent over TLS'}>
              {isVaultSpec(p.email) && <Lock size={11} color="var(--success)" />}{p.email}
              <button aria-label={`Remove ${p.email}`} onClick={() => setTo(to.filter((x) => x !== p))}><X size={13} /></button>
            </span>
          ))}
          <input id="c-to" autoFocus={!to.length} value={typing} placeholder={to.length ? '' : 'name@vaultspecmail.com'} aria-invalid={bad}
            onChange={(e) => { setBad(false); setTyping(e.target.value) }}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ',' || e.key === ' ') && typing.trim()) { e.preventDefault(); add(typing) }
              if (e.key === 'Backspace' && !typing && to.length) setTo(to.slice(0, -1))
            }}
            onBlur={() => typing.trim() && add(typing)} onPaste={(e) => { e.preventDefault(); add(e.clipboardData.getData('text')) }} />
        </div>
      </div>
      <div className="cfield">
        <label htmlFor="c-subj">Subject</label>
        <input id="c-subj" value={subject} onChange={(e) => setSubject(e.target.value)} />
      </div>
      <textarea aria-label="Message" autoFocus={!!to.length} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write your message" />
      {(files.length > 0 || tooBig) && (
        <div className="cfiles">
          {files.map((f) => (
            <span key={f.name + f.size} className="recip"><Paperclip size={11} />{f.name}<small>{mb(f.size)}</small>
              <button aria-label={`Remove ${f.name}`} onClick={() => { setFiles(files.filter((x) => x !== f)); setTooBig(false) }}><X size={13} /></button>
            </span>
          ))}
          {tooBig && <span className="seal" style={{ color: 'var(--danger)' }}>Attachments can add up to 10 MB.</span>}
        </div>
      )}
      <div className="compose-f">
        {bad ? <span className="seal" style={{ color: 'var(--danger)' }}>That doesn’t look like an email address.</span>
          : !all.length ? <span className="seal">Mail to VaultSpec addresses is end-to-end encrypted.</span>
            : outside.length === 0 ? <span className="seal e2e"><Lock size={13} />End-to-end encrypted with post-quantum keys</span>
              : <span className="seal">{outside.length === all.length ? 'Outside VaultSpec, so it’s sent over TLS.' : `${outside.map((p) => p.email).join(', ')} ${outside.length > 1 ? 'are' : 'is'} outside VaultSpec, so it’s sent over TLS.`}</span>}
        <span className="grow" />
        <input ref={picker} type="file" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = '' }} />
        <button className="icon-btn" aria-label="Attach files" title="Attach files" onClick={() => picker.current?.click()}><Paperclip size={17} /></button>
        <span className="kbd" title="Send with Command or Control and Enter">⌘↵</span>
        <button className="btn btn-primary" disabled={!all.length} onClick={send}><Send size={15} />Send</button>
      </div>
    </section>
  )
}
