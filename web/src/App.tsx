import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { classify, PALETTE, type Folder, type Message, type Placement, type Rule, type Section } from './sorter'
import { CONTACTS } from './data'
import { uid, useMailStore, type State } from './store'
import { Sidebar, type View } from './ui/Sidebar'
import { sampleAccount, Settings, type AccountOps } from './ui/Settings'
import { List, type Filter } from './ui/List'
import { Reader } from './ui/Reader'
import { MoveMenu, type Always } from './ui/MoveMenu'
import { Compose, type Draft } from './ui/Compose'
import { Sorting } from './ui/Sorting'
import { SectionMark } from './ui/bits'
import { markTourSeen, Tour, tourSeen, type TourStep } from './ui/Tour'
import type { Live, Storage } from './live/session'
import { useLive } from './live/useLive'

interface Toast { text: React.ReactNode; undo?: State; extra?: { label: string; run: () => void } }

const FOLDER_COPY: Record<Folder | 'starred', { title: string; description: string; empty: [string, string] }> = {
  inbox: { title: 'Inbox', description: '', empty: ['', ''] },
  starred: { title: 'Starred', description: 'Messages you starred, from any section or folder.', empty: ['Nothing starred', 'Press S on a message to star it.'] },
  drafts: { title: 'Drafts', description: 'Encrypted on this device before they’re saved.', empty: ['No drafts', 'A message you close before sending is kept here.'] },
  sent: { title: 'Sent', description: 'Your copies are encrypted with your own key.', empty: ['Nothing sent yet', 'Mail you send shows up here.'] },
  archive: { title: 'Archive', description: 'Out of your sections, still searchable.', empty: ['Archive is empty', 'Press E to archive a message.'] },
  spam: { title: 'Spam', description: 'Flagged by the server’s spam check when it arrived. Deleted after 30 days.', empty: ['No spam', 'Mail that fails sender checks or scores as spam lands here.'] },
  trash: { title: 'Trash', description: 'Deleted for good after 30 days.', empty: ['Trash is empty', 'Deleted mail stays here for 30 days.'] },
}

const typingIn = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

export default function App({ live, onSignOut }: { live?: Live; onSignOut?: () => void }) {
  const [state, rawDispatch] = useMailStore(!!live)
  const sync = useLive(live, state, rawDispatch)
  // Storage shared with Drive: checked on open, every few minutes, and when the tab comes back
  const [storage, setStorage] = useState<Storage | null>(null)
  useEffect(() => {
    if (!live) return
    const check = () => { if (document.visibilityState === 'visible') live.storage().then(setStorage) }
    check()
    const timer = setInterval(check, 5 * 60_000)
    document.addEventListener('visibilitychange', check)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check) }
  }, [live])
  const dispatch = sync.send
  const accountOps = useMemo<AccountOps>(() => live ?? sampleAccount(), [live])
  const [view, setView] = useState<View>({ kind: 'section', id: 'primary' })
  const [selected, setSelected] = useState<string>()
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState<{ anchor: DOMRect; id: string } | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [drawer, setDrawer] = useState(false)
  const [pane, setPane] = useState<'list' | 'reader'>('list')
  const searchRef = useRef<HTMLInputElement>(null)
  const justMade = useRef(new Map<string, Section>())

  useEffect(() => {
    const root = document.documentElement
    if (state.theme === 'system') root.removeAttribute('data-theme'); else root.dataset.theme = state.theme
  }, [state.theme])

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 7000); return () => clearTimeout(t) }, [toast])

  const sectionsById = useMemo(() => new Map(state.sections.map((s) => [s.id, s])), [state.sections])
  const placements = useMemo(() => {
    const map = new Map<string, Placement>()
    for (const m of state.messages) if (m.folder === 'inbox') map.set(m.id, classify(m, state.rules, state.sections, CONTACTS))
    return map
  }, [state.messages, state.rules, state.sections])

  const unread: Record<string, number> = {}, inSection: Record<string, number> = {}
  for (const m of state.messages) {
    const p = placements.get(m.id)
    if (!p) continue
    inSection[p.sectionId] = (inSection[p.sectionId] || 0) + 1
    if (m.unread) unread[p.sectionId] = (unread[p.sectionId] || 0) + 1
  }
  const folderCounts = {
    drafts: state.messages.filter((m) => m.folder === 'drafts').length,
    spam: state.messages.filter((m) => m.folder === 'spam').length,
  }

  const section = view.kind === 'section' ? sectionsById.get(view.id) : undefined
  const visible = useMemo(() => {
    let list: Message[] = []
    if (view.kind === 'section') list = state.messages.filter((m) => placements.get(m.id)?.sectionId === view.id)
    else if (view.kind === 'folder') list = view.id === 'starred' ? state.messages.filter((m) => m.starred && m.folder !== 'trash') : state.messages.filter((m) => m.folder === view.id)
    if (filter === 'unread') list = list.filter((m) => m.unread)
    if (filter === 'files') list = list.filter((m) => m.attachments?.length)
    const q = query.trim().toLowerCase()
    if (q) list = list.filter((m) => [m.from.name, m.from.email, m.subject, ...m.body, ...m.to.map((t) => t.email)].join(' ').toLowerCase().includes(q))
    return list.sort((a, b) => b.date.localeCompare(a.date))
  }, [state.messages, placements, view, filter, query])

  const current = state.messages.find((m) => m.id === selected && visible.some((v) => v.id === m.id))
  const currentPlacement = current ? placements.get(current.id) : undefined

  const go = (v: View) => { setView(v); setSelected(undefined); setFilter('all'); setQuery(''); setDrawer(false); setPane('list') }
  const { openBody } = sync
  const open = useCallback((id: string) => { setSelected(id); setPane('reader'); dispatch({ type: 'open', id }); openBody(id) }, [dispatch, openBody])
  // The sample mailbox opens with its first message read, so the envelope header shows from the start on wide screens
  const sampleOpened = useRef(false)
  useEffect(() => {
    if (live || sampleOpened.current || !visible.length || !matchMedia('(min-width: 881px)').matches) return
    sampleOpened.current = true
    open(visible[0].id)
  }, [live, visible, open])
  // The guided look around: once per mailbox on this device, and again from Settings
  const who = live ? live.account.id : 'sample'
  const [tour, setTour] = useState(false)
  const tourChecked = useRef(false)
  useEffect(() => {
    if (tourChecked.current || view.kind !== 'section' || (live && !visible.length)) return
    if (tourSeen(who)) { tourChecked.current = true; return }
    const t = setTimeout(() => { tourChecked.current = true; setTour(true) }, 700)
    return () => clearTimeout(t)
  }, [who, live, view.kind, visible.length])
  const narrow = () => matchMedia('(max-width: 880px)').matches
  const one = (sel: string) => document.querySelector(sel)
  const firstMail = () => visible.find((m) => m.unread) ?? visible[0]
  const tourSteps: TourStep[] = [
    { id: 'hello', title: 'A quick look around', text: `${live ? 'Your mailbox' : 'This sample mailbox'} sorts and opens mail on this device. Here's where things are; it takes under a minute.`,
      before: () => { setDraft(null); setMenu(null); setDrawer(false); if (view.kind !== 'section' || view.id !== 'primary') go({ kind: 'section', id: 'primary' }) } },
    { id: 'sections', title: 'Sections sort themselves', text: 'Primary, Work, Transactional and the rest are worked out here, after each message is decrypted. The server never learns what your mail is about.',
      before: () => { setPane('list'); setDrawer(narrow()) }, target: () => [...document.querySelectorAll('[data-tour="section"]')] },
    { id: 'sealed', title: 'Unopened mail stays sealed', text: 'Mail you haven\'t opened keeps a band of tint, like the inside of a security envelope. It lifts once you open it.',
      before: () => { setDrawer(false); setPane('list') }, target: () => one('.rows .row.unread') },
    { id: 'envelope', title: 'Who it was sealed for', text: 'Every message says which of your addresses it was sealed for, how, and that it was opened only on this device.',
      before: () => { const m = firstMail(); if (m && current?.id !== m.id) open(m.id); else setPane('reader') }, target: () => one('.reader .env') },
    { id: 'why', title: 'It always says why', text: 'This line explains why a message is in its section. Not right? Move it once and tick “Always”, and mail from that sender follows.',
      before: () => setPane('reader'), target: () => one('.reader .why') },
    { id: 'compose', title: 'Write a message', text: 'Mail to other VaultSpec addresses is encrypted end to end. Press C from anywhere to start one.',
      before: () => { if (narrow()) { setPane('list'); setDrawer(false) } }, target: () => (narrow() ? one('.compose-btn') : one('[data-tour="compose"]')) },
    { id: 'settings', title: 'Make it yours', text: 'Your addresses, password, recovery and theme live in Settings. You can replay this tour from there.',
      before: () => setDrawer(narrow()), target: () => one('[data-tour="settings"]') },
  ]
  const endTour = useCallback(() => { setTour(false); setDrawer(false); markTourSeen(who) }, [who])

  const neighbour = (id: string) => { const i = visible.findIndex((m) => m.id === id); return visible[i + 1]?.id || visible[i - 1]?.id }
  const leave = (id: string) => { const next = neighbour(id); if (next) open(next); else { setSelected(undefined); setPane('list') } }

  const newSection = (name: string) => {
    const used = new Set(state.sections.map((s) => s.color))
    const id = uid('s')
    const section: Section = { id, name, description: '', color: PALETTE.find((c) => !used.has(c)) || PALETTE[6], icon: 'tag', builtin: false, hidden: false }
    justMade.current.set(id, section)
    dispatch({ type: 'addSection', section })
    return id
  }

  const move = (id: string, sectionId: string, always: Always) => {
    const m = state.messages.find((x) => x.id === id)
    if (!m) return
    const before = state
    const ruleFor = (scope: 'sender' | 'domain'): Rule => ({ id: uid('r'), kind: scope, value: scope === 'sender' ? m.from.email.toLowerCase() : m.from.email.split('@')[1].toLowerCase(), sectionId, source: 'you', enabled: true })
    setMenu(null)
    if (placements.get(id)?.sectionId === sectionId && !always) return
    if (view.kind === 'section' && view.id !== sectionId) leave(id)
    const target = sectionsById.get(sectionId) || justMade.current.get(sectionId)
    const name = target?.name || 'the new section'
    const label = <span className="msg">Moved to <SectionMark section={target} /><b>{name}</b></span>
    if (always) {
      const rule = ruleFor(always)
      dispatch({ type: 'move', id, sectionId, rule })
      setToast({ text: <span className="msg">{label}<span className="muted">· future mail from {rule.value} too</span></span>, undo: before })
    } else {
      dispatch({ type: 'move', id, sectionId })
      setToast({ text: label, undo: before, extra: { label: `Always for ${m.from.email}`, run: () => { dispatch({ type: 'move', id, sectionId, rule: ruleFor('sender') }); setToast({ text: <span className="msg">Rule added: mail from <b>{m.from.email}</b> goes to {name}</span>, undo: before }) } } })
    }
  }

  const toFolder = (id: string, folder: Folder) => {
    const before = state
    leave(id)
    dispatch({ type: 'folder', id, folder })
    const words: Record<Folder, string> = { archive: 'Archived', spam: 'Marked as spam', trash: 'Moved to Trash', inbox: 'Moved to your inbox', sent: 'Restored', drafts: 'Saved' }
    setToast({ text: words[folder], undo: before })
  }

  const reply = (m: Message) => {
    const to = m.folder === 'sent' ? m.to : [m.from]
    setDraft({
      to, subject: m.folder === 'sent' || /^re:/i.test(m.subject) ? m.subject : `Re: ${m.subject}`, body: '',
      // Threading: the reply points at this message, so it joins the same conversation in every mail app
      inReplyTo: m.folder === 'sent' ? null : m.messageId ?? null,
      references: m.folder === 'sent' || !m.messageId ? [] : [...(m.references ?? []), m.messageId],
    })
  }

  // Keyboard: J/K, E, M, S, U, C, #, /, Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typingIn(e.target) || draft || menu || tour) return
      const i = visible.findIndex((m) => m.id === selected)
      const k = e.key
      if (k === 'j' || k === 'ArrowDown') { const n = visible[Math.min(i + 1, visible.length - 1)]; if (n) { e.preventDefault(); open(n.id) } }
      else if (k === 'k' || k === 'ArrowUp') { const n = visible[Math.max(i - 1, 0)]; if (n) { e.preventDefault(); open(n.id) } }
      else if (k === 'c') { e.preventDefault(); setDraft({ to: [], subject: '', body: '' }) }
      else if (k === '/') { e.preventDefault(); searchRef.current?.focus() }
      else if (k === 'Escape') { setPane('list'); setDrawer(false) }
      else if (current) {
        if (k === 'e' && current.folder === 'inbox') toFolder(current.id, 'archive')
        else if (k === '#' || k === 'Delete') toFolder(current.id, 'trash')
        else if (k === 's') dispatch({ type: 'star', id: current.id })
        else if (k === 'u') dispatch({ type: 'toggleRead', id: current.id })
        else if (k === 'r') { e.preventDefault(); reply(current) }
        else if (k === 'm' && current.folder === 'inbox') {
          e.preventDefault()
          const btn = document.querySelector<HTMLElement>('.actions [aria-haspopup="menu"]')
          if (btn) setMenu({ anchor: btn.getBoundingClientRect(), id: current.id })
        }
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  const sendLive = async (m: Message) => {
    if (!live) return
    try {
      const r = await live.send({
        from: m.from.email, to: m.to, subject: m.subject === '(No subject)' ? '' : m.subject, text: m.body.join('\n\n'),
        inReplyTo: m.inReplyTo ?? null, references: m.references, files: m.files, draftId: m.id,
      })
      setDraft(null)
      setToast({ text: r.endToEnd ? 'Sent, end-to-end encrypted' : 'Sent' })
      sync.pull()
    } catch (e) {
      setToast({ text: (e as Error).message || 'Couldn’t send. Your message is still here.' })
    }
  }

  const saveDraftLive = async (m: Message) => {
    if (!live) return
    try {
      await live.saveDraft({ id: m.id, from: m.from.email, to: m.to, subject: m.subject === '(No subject)' ? '' : m.subject, text: m.body.join('\n\n'), inReplyTo: m.inReplyTo ?? null, references: m.references, files: m.files })
      setToast({ text: 'Draft saved, encrypted' })
      sync.pull()
    } catch (e) {
      setToast({ text: `Couldn’t save the draft: ${(e as Error).message}` })
    }
  }

  const copy = view.kind === 'folder' ? FOLDER_COPY[view.id] : undefined
  const menuMsg = menu && state.messages.find((m) => m.id === menu.id)

  return (
    <div className={`shell${view.kind === 'sorting' || view.kind === 'settings' ? ' wide' : ''}${drawer ? ' drawer' : ''}`} data-pane={pane}>
      <Sidebar view={view} go={go} sections={state.sections} unread={unread} folderCounts={folderCounts}
        signOut={onSignOut} sample={!live} storage={storage} compose={() => { setDraft({ to: [], subject: '', body: '' }); setDrawer(false) }} />
      {drawer && <div className="scrim" onClick={() => setDrawer(false)} />}

      {view.kind === 'settings' ? (
        <Settings ops={accountOps} sample={!live} tab={view.tab} setTab={(tab) => setView({ kind: 'settings', tab })}
          theme={state.theme} setTheme={(theme) => dispatch({ type: 'theme', theme })} openDrawer={() => setDrawer(true)} notify={(text) => setToast({ text })}
          onTour={() => { go({ kind: 'section', id: 'primary' }); setTour(true) }} />
      ) : view.kind === 'sorting' ? (
        <Sorting live={!!live} tab={view.tab} setTab={(tab) => setView({ kind: 'sorting', tab })} sections={state.sections} rules={state.rules} counts={inSection} dispatch={dispatch} openDrawer={() => setDrawer(true)} />
      ) : (
        <>
          <List
            sample={!live} compose={() => setDraft({ to: [], subject: '', body: '' })}
            title={section?.name || copy?.title || ''}
            description={section ? `${section.description || 'A section you made.'} Sorted on this device.` : copy?.description || ''}
            section={section} messages={visible} placements={placements} sectionsById={sectionsById}
            showSection={view.kind === 'folder' && view.id === 'starred'} selected={current?.id} open={open}
            filter={filter} setFilter={setFilter} query={query} setQuery={setQuery} searchRef={searchRef} openDrawer={() => setDrawer(true)}
            empty={section ? { title: `Nothing in ${section.name}`, text: `Move a message here with “Move to section”, or add a rule in Sorting rules, and similar mail will land here.` } : { title: copy?.empty[0] || '', text: copy?.empty[1] || '' }}
          />
          <Reader
            message={current} placement={currentPlacement} section={currentPlacement && sectionsById.get(currentPlacement.sectionId)}
            onMoveMenu={(anchor) => current && setMenu({ anchor, id: current.id })}
            onFolder={(f) => current && toFolder(current.id, f)}
            onStar={() => current && dispatch({ type: 'star', id: current.id })}
            onUnread={() => { if (current) { dispatch({ type: 'toggleRead', id: current.id }); setSelected(undefined); setPane('list') } }}
            onReply={() => current && reply(current)}
            onEditDraft={async () => {
              if (!current) return
              // A saved draft's attachments come back from its decrypted copy
              const files = await Promise.all((current.attachments ?? []).filter((a) => a.url).map(async (a) => new File([await (await fetch(a.url!)).blob()], a.name)))
              setDraft({ id: current.id, to: current.to, subject: current.subject === '(No subject)' ? '' : current.subject, body: current.body.join('\n\n'), from: current.from.email, inReplyTo: current.inReplyTo, references: current.references, files })
            }}
            onDeleteForever={() => { if (current) { const id = current.id; leave(id); dispatch({ type: 'deleteForever', id }); setToast({ text: 'Deleted for good' }) } }}
            onBack={() => setPane('list')}
          />
        </>
      )}

      {menu && menuMsg && (
        <MoveMenu anchor={menu.anchor} message={menuMsg} sections={state.sections} current={placements.get(menuMsg.id)?.sectionId || ''}
          onMove={(sid, always) => move(menuMsg.id, sid, always)} onNewSection={newSection} onClose={() => setMenu(null)} />
      )}

      {draft && (
        <Compose key={draft.id || 'new'} initial={draft} onClose={() => setDraft(null)}
          onSaveDraft={(m) => { if (live) { saveDraftLive(m); return } dispatch({ type: 'saveDraft', message: { ...m, files: undefined } }); setToast({ text: 'Draft saved, encrypted' }) }}
          onSend={(m) => { if (live) { sendLive(m); return } const before = state; dispatch({ type: 'send', message: m }); setDraft(null); setToast({ text: m.e2e ? 'Sent, end-to-end encrypted' : 'Sent', undo: before }) }} />
      )}

      {tour && <Tour steps={tourSteps} onDone={endTour} />}

      {toast && (
        <div className="toast" role="status">
          {typeof toast.text === 'string' ? <span className="msg">{toast.text}</span> : toast.text}
          {toast.extra && <button className="btn btn-secondary btn-sm" onClick={toast.extra.run}>{toast.extra.label}</button>}
          {toast.undo && <button className="btn btn-secondary btn-sm" onClick={() => { dispatch({ type: 'restore', state: toast.undo! }); setToast(null) }}>Undo</button>}
        </div>
      )}
    </div>
  )
}
