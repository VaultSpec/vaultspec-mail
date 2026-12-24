import { Menu, Paperclip, PenLine, Search, Star } from 'lucide-react'
import type { Message, Placement, Section } from '../sorter'
import { SectionMark, when } from './bits'

export type Filter = 'all' | 'unread' | 'files'

export function List({ title, description, section, messages, placements, sectionsById, showSection, selected, open, filter, setFilter, query, setQuery, searchRef, empty, openDrawer, compose, sample }: {
  /** New message, shown here on phones where the side bar is a drawer */
  compose: () => void
  /** The sample mailbox: its people and messages are made up */
  sample?: boolean
  title: string
  description: string
  section?: Section
  messages: Message[]
  placements: Map<string, Placement>
  sectionsById: Map<string, Section>
  showSection: boolean
  selected?: string
  open: (id: string) => void
  filter: Filter
  setFilter: (f: Filter) => void
  query: string
  setQuery: (q: string) => void
  searchRef: React.RefObject<HTMLInputElement | null>
  empty: { title: string; text: string }
  openDrawer: () => void
}) {
  return (
    <section className="list" aria-label={title}>
      <header className="list-head">
        <div className="list-title">
          <button className="icon-btn drawer-btn" aria-label="Open mailboxes" onClick={openDrawer}><Menu size={18} /></button>
          {section && <SectionMark section={section} large />}
          <h1>{title}</h1>
          {sample && <span className="sample-tag">Sample mail</span>}
          <button className="btn btn-primary btn-sm compose-btn" onClick={compose}><PenLine size={14} />New</button>
        </div>
        <p className="list-desc">{description}</p>
        <div className="search">
          <Search size={15} />
          <input ref={searchRef} className="input" type="search" placeholder={`Search ${title}`} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={`Search ${title}`} />
        </div>
        <div className="filters" role="group" aria-label="Filter">
          {([['all', 'All'], ['unread', 'Unread'], ['files', 'Has attachment']] as const).map(([f, label]) => (
            <button key={f} className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>{label}</button>
          ))}
        </div>
      </header>
      <div className="rows" role="listbox" aria-label="Messages">
        {messages.length === 0 && (
          <div className="empty">
            <h3>{query ? 'No matches' : empty.title}</h3>
            <p>{query ? `Nothing here matches “${query}”. Search runs on this device, over mail you’ve opened in this browser.` : empty.text}</p>
          </div>
        )}
        {messages.map((m) => {
          const p = placements.get(m.id)
          const sec = p && sectionsById.get(p.sectionId)
          const person = m.folder === 'sent' || m.folder === 'drafts' ? m.to[0] || m.from : m.from
          return (
            <button key={m.id} role="option" aria-selected={selected === m.id} className={`row${m.unread ? ' unread' : ''}`} onClick={() => open(m.id)}>
              <span style={{ display: 'block', minWidth: 0 }}>
                <span className="top">
                  <span className="who truncate">{m.folder === 'sent' ? `To ${person.name}` : m.folder === 'drafts' ? <><span style={{ color: 'var(--seal)' }}>Draft</span> · {person.name}</> : person.name}</span>
                  {m.starred && <Star size={13} fill="var(--favorite)" color="var(--favorite)" aria-label="Starred" />}
                  <span className="when">{m.unread && <span className="unread-dot" role="img" aria-label="Unread" />}{when(m.date)}</span>
                </span>
                <span className="line2 truncate"><span className="subj">{m.subject}</span><span className="prev"> — {m.body.join(' ')}</span></span>
                {(showSection && sec) || m.attachments?.length ? (
                  <span className="meta">
                    {showSection && sec && <span className="tag"><SectionMark section={sec} />{sec.name}</span>}
                    {m.attachments?.length ? <span className="tag"><Paperclip size={12} />{m.attachments.length === 1 ? m.attachments[0].name : `${m.attachments.length} files`}</span> : null}
                  </span>
                ) : null}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
