import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, Plus } from 'lucide-react'
import { domainOf, type Message, type Section } from '../sorter'
import { SectionMark } from './bits'

export type Always = null | 'sender' | 'domain'

const PERSONAL = ['gmail.com', 'outlook.com', 'yahoo.com', 'icloud.com', 'vaultspecmail.com', 'vaultspec.me', 'proton.me']

export function MoveMenu({ anchor, message, sections, current, onMove, onNewSection, onClose }: {
  anchor: DOMRect
  message: Message
  sections: Section[]
  current: string
  onMove: (sectionId: string, always: Always) => void
  onNewSection: (name: string) => string
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [always, setAlways] = useState(false)
  const domain = domainOf(message.from.email)
  const canDomain = !PERSONAL.includes(domain)
  const [scope, setScope] = useState<'sender' | 'domain'>('sender')
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [pos, setPos] = useState({ left: anchor.left, top: anchor.bottom + 6 })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const w = el.offsetWidth, h = el.offsetHeight
    setPos({ left: Math.max(8, Math.min(anchor.left, innerWidth - w - 8)), top: anchor.bottom + 6 + h > innerHeight - 8 ? Math.max(8, anchor.top - h - 6) : anchor.bottom + 6 })
  }, [anchor])

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('.mi')?.focus()
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose() }
    addEventListener('pointerdown', down)
    return () => removeEventListener('pointerdown', down)
  }, [onClose])

  const pick = (id: string) => onMove(id, always ? scope : null)

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return }
    if (naming) return
    const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('.mi') || [])]
    const i = items.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus() }
    const n = Number(e.key)
    const visible = sections.filter((s) => !s.hidden)
    if (n >= 1 && n <= visible.length) { e.preventDefault(); pick(visible[n - 1].id) }
  }

  return (
    <div ref={ref} className="menu" role="menu" aria-label="Move to section" style={pos} onKeyDown={keys}>
      <div className="menu-h">Move to section</div>
      {sections.filter((s) => !s.hidden).map((s, i) => (
        <button key={s.id} role="menuitemradio" aria-checked={s.id === current} className={`mi${s.id === current ? ' current' : ''}`} onClick={() => pick(s.id)}>
          <SectionMark section={s} />{s.name}
          {s.id === current ? <Check size={15} className="check" /> : <span className="kbd" style={{ marginLeft: 'auto' }}>{i + 1}</span>}
        </button>
      ))}
      {naming ? (
        <form className="newsec" onSubmit={(e) => { e.preventDefault(); if (name.trim()) pick(onNewSection(name.trim())) }}>
          <input className="input" autoFocus placeholder="Section name, like Travel" value={name} onChange={(e) => setName(e.target.value)} aria-label="New section name" />
          <button className="btn btn-primary btn-sm" disabled={!name.trim()}>Add</button>
        </form>
      ) : (
        <button role="menuitem" className="mi" onClick={() => setNaming(true)}><Plus size={15} />New section…</button>
      )}
      <div className="sep" />
      <div className="always">
        <label><input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} />Always do this for future mail</label>
        {always && (
          <select className="input" value={scope} onChange={(e) => setScope(e.target.value as 'sender' | 'domain')} aria-label="Which mail">
            <option value="sender">From {message.from.email}</option>
            {canDomain && <option value="domain">From anyone at {domain}</option>}
          </select>
        )}
      </div>
    </div>
  )
}
