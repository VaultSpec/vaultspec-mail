import { Archive, ArrowLeft, Download, FileText, Inbox, Lock, ShieldAlert, Check, Undo2, MailOpen, OctagonAlert, PenLine, Reply, RotateCcw, Star, Trash2 } from 'lucide-react'
import { isVaultSpec, type Folder, type Message, type Placement, type Section } from '../sorter'
import { Avatar, SectionMark, when } from './bits'

export function Reader({ message, placement, section, onMoveMenu, onFolder, onStar, onUnread, onReply, onEditDraft, onDeleteForever, onBack }: {
  message?: Message
  placement?: Placement
  section?: Section
  onMoveMenu: (anchor: DOMRect) => void
  onFolder: (f: Folder) => void
  onStar: () => void
  onUnread: () => void
  onReply: () => void
  onEditDraft: () => void
  onDeleteForever: () => void
  onBack: () => void
}) {
  if (!message) {
    return (
      <main className="reader">
        <div className="reader-empty">
          <div className="stack">
            <MailOpen size={28} strokeWidth={1.5} />
            <h2>Pick a message to read</h2>
            <p>Your mail is sorted into sections on this device after it’s decrypted, so the server never learns what’s in Work or Transactional.</p>
            <div className="keys">
              <span className="kbd">J K</span><span>Next and previous message</span>
              <span className="kbd">M</span><span>Move to another section</span>
              <span className="kbd">E</span><span>Archive</span>
              <span className="kbd">C</span><span>New message</span>
              <span className="kbd">/</span><span>Search</span>
            </div>
          </div>
        </div>
      </main>
    )
  }
  const m = message
  const outgoing = m.folder === 'sent' || m.folder === 'drafts'
  const e2e = outgoing ? m.to.every((t) => isVaultSpec(t.email)) : m.e2e
  // The envelope's address window: whose keys this copy is sealed for, then how it was sealed
  const sealedFor = outgoing ? m.from.email : (m.to[0]?.email || m.from.email)
  const lock = outgoing
    ? e2e
      ? { cls: 'e2e', text: <>Sealed for <b>{m.to.map((t) => t.email).join(', ')}</b> · end-to-end, post-quantum keys</> }
      : { cls: 'arrival', text: <>Your copy sealed for <b>{sealedFor}</b> · sent over TLS to an address outside VaultSpec</> }
    : e2e
      ? { cls: 'e2e', text: <>Sealed for <b>{sealedFor}</b> · end-to-end, post-quantum keys · opened on this device</> }
      : { cls: 'arrival', text: <>Sealed for <b>{sealedFor}</b> when it arrived · post-quantum key · opened on this device</> }

  const moveBtn = (label: string) => (
    <button className="pill" aria-haspopup="menu" onClick={(e) => onMoveMenu(e.currentTarget.getBoundingClientRect())}>
      {section ? <SectionMark section={section} /> : null}<span className="lbl">{label}</span>
    </button>
  )

  return (
    <main className="reader" aria-label="Message">
      <div key={m.id} className={`env ${lock.cls}`} role="note">
        <span className="seal-mark" aria-hidden="true">{e2e ? <Lock size={11} strokeWidth={2.6} /> : <Check size={11} strokeWidth={2.6} />}</span>
        <span>{lock.text}</span>
      </div>
      <div className="reader-in">
        <div className="actions" role="toolbar" aria-label="Message actions">
          <button className="icon-btn back" aria-label="Back to list" onClick={onBack}><ArrowLeft size={18} /></button>
          {m.folder === 'inbox' && <>
            <button className="pill primary" onClick={onReply}><Reply size={15} /><span className="lbl">Reply</span></button>
            <button className="pill" onClick={() => onFolder('archive')}><Archive size={15} /><span className="lbl">Archive</span></button>
            {moveBtn('Move to section')}
            <button className="pill" onClick={() => onFolder('spam')}><OctagonAlert size={15} /><span className="lbl">Spam</span></button>
            <button className="pill" onClick={() => onFolder('trash')} aria-label="Delete"><Trash2 size={15} /></button>
          </>}
          {m.folder === 'spam' && <>
            <button className="pill" onClick={() => onFolder('inbox')}><Inbox size={15} /><span className="lbl">Not spam</span></button>
            <button className="pill" onClick={() => onFolder('trash')}><Trash2 size={15} /><span className="lbl">Delete</span></button>
          </>}
          {m.folder === 'archive' && <>
            <button className="pill" onClick={onReply}><Reply size={15} /><span className="lbl">Reply</span></button>
            <button className="pill" onClick={() => onFolder('inbox')}><Inbox size={15} /><span className="lbl">Move to inbox</span></button>
            <button className="pill" onClick={() => onFolder('trash')} aria-label="Delete"><Trash2 size={15} /></button>
          </>}
          {m.folder === 'trash' && <>
            <button className="pill" onClick={() => onFolder(m.from.email.startsWith('asha@') ? 'sent' : 'inbox')}><RotateCcw size={15} /><span className="lbl">Restore</span></button>
            <button className="pill" onClick={onDeleteForever}><Trash2 size={15} /><span className="lbl">Delete forever</span></button>
          </>}
          {m.folder === 'drafts' && <button className="pill" onClick={onEditDraft}><PenLine size={15} /><span className="lbl">Edit draft</span></button>}
          {m.folder === 'sent' && <button className="pill" onClick={onReply}><Reply size={15} /><span className="lbl">Write again</span></button>}
          <span className="grow" />
          {m.folder !== 'drafts' && <button className="icon-btn" aria-label="Mark as unread" title="Mark as unread" onClick={onUnread}><MailOpen size={17} /></button>}
          <button className={`icon-btn${m.starred ? ' on' : ''}`} aria-pressed={m.starred} aria-label="Star" title="Star (S)" onClick={onStar}>
            <Star size={17} fill={m.starred ? 'currentColor' : 'none'} />
          </button>
        </div>

        <h2 className="subject">{m.subject}</h2>
        <div className="from">
          <Avatar name={m.from.name} email={m.from.email} large />
          <div className="grow">
            <div><b>{m.from.name}</b> <span className="addr-line">{m.from.email}</span></div>
            <div className="to">To {m.to.map((t) => t.name).join(', ')} · {when(m.date, true)}</div>
          </div>
        </div>

        {m.bounce && (
          <p className="alert warn" role="note"><Undo2 size={15} /><span>
            <b>{m.bounce.permanent ? 'Not delivered' : 'Delivery delayed'}</b>
            {m.bounce.recipients.length ? <> to {m.bounce.recipients.join(', ')}</> : null}
            {m.bounce.status ? <span className="muted"> · code {m.bounce.status}</span> : null}
          </span></p>
        )}
        {m.auth?.spoofedVaultSpec ? (
          <p className="alert danger" role="alert"><ShieldAlert size={15} /><span><b>Fake sender.</b> This claims to be from a VaultSpec address but came from outside VaultSpec. Don’t reply or click its links.</span></p>
        ) : m.auth?.dmarc === 'fail' ? (
          <p className="alert danger" role="alert"><ShieldAlert size={15} /><span><b>Sender not confirmed.</b> {m.from.email.split('@')[1]} says this message didn’t come from them.</span></p>
        ) : m.auth && m.auth.spf === 'fail' && m.auth.dkim !== 'pass' ? (
          <p className="alert warn" role="note"><ShieldAlert size={15} /><span>We couldn’t confirm this came from {m.from.email.split('@')[1]}. Be careful with links and attachments.</span></p>
        ) : null}
        <div className="body">{m.body.map((p, i) => <p key={i}>{p}</p>)}</div>
        {m.receipt && <div className="receipt">{m.receipt.map(([k, v]) => <div key={k}><span>{k}</span><span>{v}</span></div>)}</div>}
        {m.attachments?.length ? (
          <div className="files">{m.attachments.map((a, i) => a.url ? (
            <a key={a.name + i} className="file" href={a.url} download={a.name} title={`Download ${a.name}`}><span className="ico"><FileText size={17} /></span><span>{a.name}<small>{a.size} · decrypted on this device</small></span><Download size={15} className="dl" /></a>
          ) : (
            <div key={a.name + i} className="file"><span className="ico"><FileText size={17} /></span><span>{a.name}<small>{a.size ? `${a.size} · ` : ''}encrypted</small></span></div>
          ))}</div>
        ) : null}

        {m.folder === 'inbox' && placement && section && (
          <p className="why">
            <SectionMark section={section} />
            <span>In <b>{section.name}</b> because {placement.reason}.</span>
            <button className="link" onClick={(e) => onMoveMenu(e.currentTarget.getBoundingClientRect())}>Not right?</button>
          </p>
        )}
      </div>
    </main>
  )
}
