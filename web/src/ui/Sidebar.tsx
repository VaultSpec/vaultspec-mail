import { Archive, FileText, LogOut, Monitor, Moon, OctagonAlert, PenLine, Send, SlidersHorizontal, Star, Sun, Trash2 } from 'lucide-react'
import type { Folder, Section } from '../sorter'
import type { State } from '../store'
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

export function Sidebar({ view, go, sections, unread, folderCounts, theme, setTheme, compose, signOut }: {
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
        <p className="proto">{signOut ? 'Encrypted for your keys when it arrives. Opened only on this device.' : 'Sample mail. Nothing is sent.'}</p>
      </div>
    </nav>
  )
}
