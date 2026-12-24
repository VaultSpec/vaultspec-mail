import { useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, Eye, EyeOff, Info, Menu, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { iconOf, PALETTE, ruleText, SECTION_ICONS, type Rule, type RuleKind, type Section } from '../sorter'
import type { Action } from '../store'
import { uid } from '../store'
import { ink, PALETTE_NAMES, SECTION_ICON, SectionMark } from './bits'

const ALWAYS_ON: [string, string][] = [
  ['Receipts from payment services, like Razorpay and Stripe', 'transactional'],
  ['Social networks, like LinkedIn and Instagram', 'social'],
  ['Orders, payments, bookings and statements', 'transactional'],
  ['Mailing lists you can unsubscribe from', 'newsletters'],
  ['Automatic notifications (no-reply, alerts)', 'updates'],
  ['Everything else from a person', 'primary'],
]

export function Sorting({ live, tab, setTab, sections, rules, counts, dispatch, openDrawer }: {
  live?: boolean
  tab: 'sections' | 'rules'
  setTab: (t: 'sections' | 'rules') => void
  sections: Section[]
  rules: Rule[]
  counts: Record<string, number>
  dispatch: React.Dispatch<Action>
  openDrawer: () => void
}) {
  return (
    <main className="page">
      <div className="page-in">
        <div className="list-title" style={{ gap: 6 }}>
          <button className="icon-btn drawer-btn" aria-label="Open mailboxes" onClick={openDrawer}><Menu size={18} /></button>
          <h1>Sorting</h1>
        </div>
        <p className="lede">VaultSpec Mail sorts your inbox on this device, after each message is decrypted. Your sections and rules are encrypted and synced to your other devices, so the server never learns them.</p>
        <div className="tabs" role="tablist">
          <button role="tab" className="tab" aria-selected={tab === 'rules'} onClick={() => setTab('rules')}>Rules</button>
          <button role="tab" className="tab" aria-selected={tab === 'sections'} onClick={() => setTab('sections')}>Sections</button>
        </div>
        {tab === 'rules' ? <Rules sections={sections} rules={rules} dispatch={dispatch} /> : <Sections sections={sections} counts={counts} dispatch={dispatch} />}
        {!live && <p className="note"><RotateCcw size={14} /><span>This prototype keeps everything in this browser. <button className="link" onClick={() => dispatch({ type: 'reset' })}>Reset the sample mail</button></span></p>}
      </div>
    </main>
  )
}

function SectionPicker({ value, sections, onChange, label }: { value: string; sections: Section[]; onChange: (id: string) => void; label: string }) {
  return (
    <select className="input" style={{ width: 170, height: 34 }} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  )
}

function Rules({ sections, rules, dispatch }: { sections: Section[]; rules: Rule[]; dispatch: React.Dispatch<Action> }) {
  const [kind, setKind] = useState<RuleKind>('sender')
  const [value, setValue] = useState('')
  const [sectionId, setSectionId] = useState(sections[1]?.id || sections[0].id)
  const byId = new Map(sections.map((s) => [s.id, s]))
  const mine = rules.filter((r) => r.source === 'you')
  const builtIn = rules.filter((r) => r.source === 'default')
  const placeholder = kind === 'sender' ? 'ravi@acme.in' : kind === 'domain' ? 'acme.in' : 'invoice'
  const valid = value.trim() && (kind !== 'sender' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) && (kind !== 'domain' || /^[^\s@]+\.[^\s@]+$/.test(value.trim()))

  const line = (r: Rule, list: Rule[]) => (
    <div key={r.id} className={`line${r.enabled ? '' : ' off'}`}>
      <button className="toggle" role="switch" aria-checked={r.enabled} aria-label={`${r.enabled ? 'Turn off' : 'Turn on'}: ${ruleText(r)}`} onClick={() => dispatch({ type: 'updateRule', id: r.id, patch: { enabled: !r.enabled } })} />
      <div className="main"><b>{ruleText(r)}</b></div>
      <ArrowRight size={15} className="arrow" />
      <SectionMark section={byId.get(r.sectionId)} />
      <SectionPicker value={r.sectionId} sections={sections} label="Goes to section" onChange={(id) => dispatch({ type: 'updateRule', id: r.id, patch: { sectionId: id } })} />
      <button className="icon-btn" aria-label="Move up" disabled={list[0] === r} onClick={() => dispatch({ type: 'reorderRule', id: r.id, by: -1 })}><ArrowUp size={15} /></button>
      <button className="icon-btn" aria-label="Move down" disabled={list[list.length - 1] === r} onClick={() => dispatch({ type: 'reorderRule', id: r.id, by: 1 })}><ArrowDown size={15} /></button>
      <button className="icon-btn" aria-label={`Delete rule: ${ruleText(r)}`} onClick={() => dispatch({ type: 'deleteRule', id: r.id })}><Trash2 size={15} /></button>
    </div>
  )

  return (
    <>
      <div className="group">
        <div className="group-h"><span className="src you">You</span>Your rules · checked first, top to bottom</div>
        {mine.length === 0 && <div className="line"><div className="main"><small>No rules yet. Move a message to another section and tick “Always do this for future mail”, or add one below.</small></div></div>}
        {mine.map((r) => line(r, mine))}
        <form className="form" onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          dispatch({ type: 'addRule', rule: { id: uid('r'), kind, value: value.trim().toLowerCase(), sectionId, source: 'you', enabled: true } })
          setValue('')
        }}>
          <b style={{ fontSize: 13 }}>Add a rule</b>
          <div className="r">
            <select className="input" style={{ width: 170, height: 34 }} value={kind} onChange={(e) => setKind(e.target.value as RuleKind)} aria-label="When">
              <option value="sender">Mail from address</option>
              <option value="domain">Mail from domain</option>
              <option value="subject">Subject contains</option>
            </select>
            <input className="input" style={{ flex: 1, minWidth: 180, height: 34 }} placeholder={placeholder} value={value} onChange={(e) => setValue(e.target.value)} aria-label="Value" />
            <ArrowRight size={15} className="faint" />
            <SectionPicker value={sectionId} sections={sections} label="Put it in" onChange={setSectionId} />
            <button className="btn btn-primary btn-sm" disabled={!valid}><Plus size={14} />Add rule</button>
          </div>
        </form>
      </div>

      <div className="group">
        <div className="group-h"><span className="src">Built in</span>Starter rules you can change or turn off</div>
        {builtIn.map((r) => line(r, builtIn))}
      </div>

      <div className="group">
        <div className="group-h">After your rules, VaultSpec Mail sorts by what the message is</div>
        {ALWAYS_ON.map(([text, id]) => (
          <div key={text} className="line"><div className="main">{text}</div><ArrowRight size={15} className="arrow" /><SectionMark section={byId.get(id)} /><span style={{ width: 170 }}>{byId.get(id)?.name}</span></div>
        ))}
      </div>
      <p className="note"><Info size={14} /><span>Spam is checked by the server when mail arrives, before it’s encrypted, using the sender’s SPF, DKIM and DMARC results and a spam score. Sections never leave your devices.</span></p>
    </>
  )
}

type SectionLook = Pick<Section, 'name' | 'description' | 'color' | 'icon'>

const ICON_LABEL: Record<string, string> = {
  user: 'Person', briefcase: 'Briefcase', receipt: 'Receipt', bell: 'Bell', newspaper: 'Newspaper', users: 'People', tag: 'Tag', plane: 'Plane',
  house: 'House', landmark: 'Bank', 'shopping-bag': 'Shopping bag', 'graduation-cap': 'Graduation cap', 'heart-pulse': 'Health', code: 'Code',
  car: 'Car', 'gamepad-2': 'Games', utensils: 'Food', star: 'Star',
}

function SectionForm({ initial, onSave, onCancel, submit }: { initial: SectionLook & { id?: string }; onSave: (v: SectionLook) => void; onCancel?: () => void; submit: string }) {
  const [name, setName] = useState(initial.name)
  const [description, setDescription] = useState(initial.description)
  const [color, setColor] = useState(initial.color)
  const [icon, setIcon] = useState(iconOf({ id: initial.id ?? '', icon: initial.icon }))
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSave({ name: name.trim(), description: description.trim(), color, icon }) }}>
      <div className="r">
        <input className="input" style={{ width: 200, height: 34 }} placeholder="Name, like Travel" value={name} onChange={(e) => setName(e.target.value)} aria-label="Section name" autoFocus={!!onCancel} />
        <input className="input" style={{ flex: 1, minWidth: 200, height: 34 }} placeholder="What goes here (optional)" value={description} onChange={(e) => setDescription(e.target.value)} aria-label="Description" />
      </div>
      <div className="r">
        <div className="icons" role="group" aria-label="Icon" style={{ ['--c' as string]: ink(color) }}>
          {SECTION_ICONS.map((i) => { const Icon = SECTION_ICON[i]; return <button type="button" key={i} className="icon-pick" aria-pressed={icon === i} aria-label={ICON_LABEL[i]} title={ICON_LABEL[i]} onClick={() => setIcon(i)}><Icon size={17} strokeWidth={2.1} /></button> })}
        </div>
      </div>
      <div className="r">
        <div className="swatches" role="group" aria-label="Colour">
          {PALETTE.map((c, i) => <button type="button" key={c} className="swatch" style={{ ['--c' as string]: ink(c) }} aria-pressed={color === c} aria-label={PALETTE_NAMES[i]} title={PALETTE_NAMES[i]} onClick={() => setColor(c)} />)}
        </div>
        <span className="grow" />
        {onCancel && <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel}>Cancel</button>}
        <button className="btn btn-primary btn-sm" disabled={!name.trim()}>{submit}</button>
      </div>
    </form>
  )
}

function Sections({ sections, counts, dispatch }: { sections: Section[]; counts: Record<string, number>; dispatch: React.Dispatch<Action> }) {
  const [editing, setEditing] = useState<string | null>(null)
  const [formKey, setFormKey] = useState(0)
  return (
    <>
      <div className="group">
        <div className="group-h">Your sections, in sidebar order</div>
        {sections.map((s, i) => (
          <div key={s.id}>
            <div className={`line${s.hidden ? ' off' : ''}`}>
              <SectionMark section={s} large />
              <div className="main"><b>{s.name}</b>{!s.builtin && <span className="src" style={{ marginLeft: 8 }}>Yours</span>}<small>{s.description || 'No description'} · {counts[s.id] || 0} in inbox</small></div>
              <button className="icon-btn" aria-label={`Edit ${s.name}`} onClick={() => setEditing(editing === s.id ? null : s.id)}><Pencil size={15} /></button>
              <button className="icon-btn" aria-label={s.hidden ? `Show ${s.name}` : `Hide ${s.name}`} title={s.hidden ? 'Show in sidebar' : 'Hide from sidebar'} disabled={s.id === 'primary'} onClick={() => dispatch({ type: 'updateSection', id: s.id, patch: { hidden: !s.hidden } })}>{s.hidden ? <EyeOff size={15} /> : <Eye size={15} />}</button>
              <button className="icon-btn" aria-label={`Move ${s.name} up`} disabled={i === 0} onClick={() => dispatch({ type: 'reorderSection', id: s.id, by: -1 })}><ArrowUp size={15} /></button>
              <button className="icon-btn" aria-label={`Move ${s.name} down`} disabled={i === sections.length - 1} onClick={() => dispatch({ type: 'reorderSection', id: s.id, by: 1 })}><ArrowDown size={15} /></button>
              <button className="icon-btn" aria-label={`Delete ${s.name}`} title={s.builtin ? 'Built-in sections can be hidden, not deleted' : 'Delete section; its mail is sorted again'} disabled={s.builtin} onClick={() => dispatch({ type: 'deleteSection', id: s.id })}><Trash2 size={15} /></button>
            </div>
            {editing === s.id && <SectionForm initial={s} submit="Save" onCancel={() => setEditing(null)} onSave={(v) => { dispatch({ type: 'updateSection', id: s.id, patch: v }); setEditing(null) }} />}
          </div>
        ))}
        <div style={{ borderTop: '1px solid var(--outline)' }}>
          <div className="group-h" style={{ background: 'transparent', paddingBottom: 0 }}><Plus size={14} />New section</div>
          <SectionForm key={formKey} initial={{ name: '', description: '', icon: 'tag', color: PALETTE.find((c) => !sections.some((x) => x.color === c)) || PALETTE[6] }} submit="Add section"
            onSave={(v) => { dispatch({ type: 'addSection', section: { id: uid('s'), builtin: false, hidden: false, ...v } }); setFormKey(formKey + 1) }} />
        </div>
      </div>
      <p className="note"><Info size={14} /><span>Hidden sections still sort mail; you can open them again here. Deleting a section you made sends its mail back through the rules, and removes rules that pointed at it.</span></p>
    </>
  )
}
