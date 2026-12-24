import { Archive, FileText, LogOut, Monitor, Moon, OctagonAlert, PenLine, Send, SlidersHorizontal, Star, Sun, Trash2 } from 'lucide-react'
import type { Folder, Section } from '../sorter'
import type { State } from '../store'
import type { Storage } from '../live/session'
import { ME } from '../data'
import { Avatar, SectionMark, Logo } from './bits'

export type View = { kind: 'section'; id: string } | { kind: 'folder'; id: Folder | 'starred' } | { kind: 'sorting'; tab: 'sections' | 'rules' }

const FOLDERS: { id: Folder | 'starred'; name: string; icon: typeof Archive }[] = [
  { id: 'starred', name: 'Starred', icon: Star },
  { id: 'drafts', name: 'Drafts', icon: FileText },
  { id: 'sent', name: 'Sent', icon: Send },
  { id: 'archive', name: 'Archive', icon: Archive },
  { id: 'spam', name: 'Spam', icon: OctagonAlert },
  { id: 'trash', name: 'Trash', icon: Trash2 },
]

export function Sidebar({ view, go, sections, unread, folderCounts, theme, setTheme, compose, signOut, sample, storage }: {
  /** The sample mailbox: made-up people, nothing sent */
  sample?: boolean
  /** Shared with Drive; only for a real mailbox */
  storage?: Storage | null
  view: View
  go: (v: View) => void
  /** Signed in to a real mailbox */
  signOut?: () => void
  sections: Section[]
  unread: Record<string, number>
  folderCounts: Record<string, number>
  theme: State['theme']
  setTheme: (t: State['theme']) => void
  compose: () => void
}) {
  const here = (v: View) => (JSON.stringify(v) === JSON.stringify(view) ? 'page' : undefined)
  return (
    <nav className="side" aria-label="Mailboxes">
      <div className="brand"><Logo />VaultSpec Mail</div>
      <button className="btn btn-primary" onClick={compose}><PenLine size={16} />New message</button>

      <div className="side-h"><span>Sections</span><button onClick={() => go({ kind: 'sorting', tab: 'sections' })}>Edit</button></div>
      {sections.filter((s) => !s.hidden).map((s) => (
        <button key={s.id} className="nav" aria-current={here({ kind: 'section', id: s.id })} onClick={() => go({ kind: 'section', id: s.id })}>
          <SectionMark section={s} />{s.name}
          {unread[s.id] ? <span className="count" aria-label={`${unread[s.id]} unread`}>{unread[s.id]}</span> : null}
        </button>
      ))}

      <div className="side-h"><span>Folders</span></div>
      {FOLDERS.map(({ id, name, icon: Icon }) => (
        <button key={id} className="nav" aria-current={here({ kind: 'folder', id })} onClick={() => go({ kind: 'folder', id })}>
          <Icon size={16} strokeWidth={1.8} />{name}
          {folderCounts[id] ? <span className="count">{folderCounts[id]}</span> : null}
        </button>
      ))}

      <div className="side-foot">
        <button className="nav" aria-current={view.kind === 'sorting' ? 'page' : undefined} onClick={() => go({ kind: 'sorting', tab: 'rules' })}>
          <SlidersHorizontal size={16} strokeWidth={1.8} />Sorting rules
        </button>
        {storage && <StorageCard s={storage} />}
        <div className="addr">
          <Avatar name={ME.name} email={ME.email} />
          <div className="grow"><b className="truncate">{ME.name}</b><span className="muted truncate" style={{ display: 'block' }}>{ME.email}</span></div>
          {signOut && <button className="icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out"><LogOut size={15} /></button>}
        </div>
        <div className="appearance">
          <span>Appearance</span>
          <div className="seg" role="group" aria-label="Appearance">
            {([['system', Monitor, 'Match system'], ['light', Sun, 'Light'], ['dark', Moon, 'Dark']] as const).map(([t, Icon, label]) => (
              <button key={t} aria-pressed={theme === t} aria-label={label} title={label} onClick={() => setTheme(t)}><Icon size={13} /></button>
            ))}
          </div>
        </div>
        <p className="proto">{sample ? 'Sample mail with made-up people. Nothing is sent.' : 'Encrypted for your keys when it arrives. Opened only on this device.'}</p>
      </div>
    </nav>
  )
}

const PLAN_NAMES: Record<string, string> = { free: 'Free', '500gb': '500 GB', '1tb': '1 TB', '2tb': '2 TB' }

export function bytes(n: number) {
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / 1024, i = 0
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++ }
  return `${v < 10 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v)} ${units[i]}`
}

/** The one storage pool, shared with Drive. Warns at 80% and says when new mail would start bouncing. */
function StorageCard({ s }: { s: Storage }) {
  const stored = s.drive + s.mail
  const fill = s.limit ? stored / s.limit : 0
  const level = fill >= 1 ? 'full' : fill >= 0.8 ? 'warn' : ''
  const pct = (n: number) => `${Math.min(100, (n / (s.limit || 1)) * 100)}%`
  const bounce = s.mailBouncesFrom ? new Date(s.mailBouncesFrom) : null
  const when = bounce?.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
  return (
    <div className={`storage ${level}`} aria-label="Storage">
      <div className="storage-top"><b>Storage</b><span className="muted num">{bytes(stored)} of {bytes(s.limit)}</span></div>
      <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={s.limit} aria-valuenow={stored} aria-label={`${bytes(stored)} of ${bytes(s.limit)} used`}>
        <span className="m-mail" style={{ width: pct(s.mail) }} />
        <span className="m-drive" style={{ width: `min(${pct(s.drive)}, calc(100% - ${pct(s.mail)}))` }} />
      </div>
      <div className="legend"><span><i className="m-mail" />Mail {bytes(s.mail)}</span><span><i className="m-drive" />Drive {bytes(s.drive)}</span></div>
      {level === 'full'
        ? <p className="storage-note" role="alert">{bounce && bounce > new Date() ? `Storage is full. New mail still arrives until ${when}, then it bounces. Free space by deleting mail or Drive files.` : 'Storage is full, so new mail is bouncing. Free space by deleting mail or Drive files.'}</p>
        : level === 'warn' ? <p className="storage-note">Storage is {Math.floor(fill * 100)}% full. When it’s full, new mail keeps arriving for 14 days, then bounces.</p>
        : <p className="faint">{PLAN_NAMES[s.plan] ?? 'Your'} plan. Mail and Drive share one storage pool.</p>}
    </div>
  )
}
