import { useEffect, useReducer } from 'react'
import { addRule, DEFAULT_SECTIONS, type Folder, type Message, type Rule, type Section } from './sorter'
import { DEFAULT_RULES, sampleMail } from './data'

export interface State {
  messages: Message[]
  sections: Section[]
  rules: Rule[]
  theme: 'system' | 'light' | 'dark'
}

export type Action =
  | { type: 'open'; id: string }
  | { type: 'toggleRead'; id: string }
  | { type: 'star'; id: string }
  | { type: 'folder'; id: string; folder: Folder }
  | { type: 'move'; id: string; sectionId: string; rule?: Rule }
  | { type: 'send'; message: Message }
  | { type: 'saveDraft'; message: Message }
  | { type: 'deleteForever'; id: string }
  | { type: 'addSection'; section: Section }
  | { type: 'updateSection'; id: string; patch: Partial<Section> }
  | { type: 'deleteSection'; id: string }
  | { type: 'reorderSection'; id: string; by: -1 | 1 }
  | { type: 'addRule'; rule: Rule }
  | { type: 'updateRule'; id: string; patch: Partial<Rule> }
  | { type: 'deleteRule'; id: string }
  | { type: 'reorderRule'; id: string; by: -1 | 1 }
  | { type: 'theme'; theme: State['theme'] }
  | { type: 'restore'; state: State }
  | { type: 'reset' }
  | { type: 'synced'; upserts: Message[]; deletes: string[] }
  | { type: 'loaded'; id: string; patch: Partial<Message> }
  | { type: 'settings'; sections: Section[]; rules: Rule[] }

const KEY = 'vaultspec-mail-prototype-v2'

export const fresh = (): State => ({ messages: sampleMail(), sections: DEFAULT_SECTIONS, rules: DEFAULT_RULES, theme: 'system' })

function load(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (s && Array.isArray(s.messages) && Array.isArray(s.sections)) return s
  } catch { /* fall through to sample data */ }
  return fresh()
}

const patchMsg = (s: State, id: string, f: (m: Message) => Message): State => ({ ...s, messages: s.messages.map((m) => (m.id === id ? f(m) : m)) })

function swap<T extends { id: string }>(list: T[], id: string, by: -1 | 1): T[] {
  const i = list.findIndex((x) => x.id === id), j = i + by
  if (i < 0 || j < 0 || j >= list.length) return list
  const out = list.slice();[out[i], out[j]] = [out[j], out[i]]
  return out
}

function reduce(s: State, a: Action): State {
  switch (a.type) {
    case 'open': return patchMsg(s, a.id, (m) => ({ ...m, unread: false }))
    case 'toggleRead': return patchMsg(s, a.id, (m) => ({ ...m, unread: !m.unread }))
    case 'star': return patchMsg(s, a.id, (m) => ({ ...m, starred: !m.starred }))
    case 'folder': return patchMsg(s, a.id, (m) => ({ ...m, folder: a.folder }))
    case 'move': {
      if (a.rule) {
        // The rule now decides, so clear hand moves for this sender that would hide it.
        const rules = addRule(s.rules, a.rule)
        const sender = a.rule.value.toLowerCase()
        const hit = (m: Message) => (a.rule!.kind === 'sender' ? m.from.email.toLowerCase() === sender : m.from.email.toLowerCase().endsWith('@' + sender))
        return { ...s, rules, messages: s.messages.map((m) => (hit(m) ? { ...m, sectionOverride: undefined, folder: m.folder === 'spam' ? 'inbox' : m.folder } : m)) }
      }
      return patchMsg(s, a.id, (m) => ({ ...m, sectionOverride: a.sectionId, folder: m.folder === 'spam' ? 'inbox' : m.folder }))
    }
    case 'send': return { ...s, messages: [a.message, ...s.messages.filter((m) => m.id !== a.message.id)] }
    case 'saveDraft': return { ...s, messages: [a.message, ...s.messages.filter((m) => m.id !== a.message.id)] }
    case 'deleteForever': return { ...s, messages: s.messages.filter((m) => m.id !== a.id) }
    case 'addSection': return { ...s, sections: [...s.sections, a.section] }
    case 'updateSection': return { ...s, sections: s.sections.map((x) => (x.id === a.id ? { ...x, ...a.patch } : x)) }
    case 'deleteSection': return {
      ...s,
      sections: s.sections.filter((x) => x.id !== a.id),
      rules: s.rules.filter((r) => r.sectionId !== a.id),
      messages: s.messages.map((m) => (m.sectionOverride === a.id ? { ...m, sectionOverride: undefined } : m)),
    }
    case 'reorderSection': return { ...s, sections: swap(s.sections, a.id, a.by) }
    case 'addRule': return { ...s, rules: addRule(s.rules, a.rule) }
    case 'updateRule': return { ...s, rules: s.rules.map((r) => (r.id === a.id ? { ...r, ...a.patch } : r)) }
    case 'deleteRule': return { ...s, rules: s.rules.filter((r) => r.id !== a.id) }
    case 'reorderRule': return { ...s, rules: swap(s.rules, a.id, a.by) }
    case 'theme': return { ...s, theme: a.theme }
    // Undo puts back an earlier snapshot, but keeps mail that arrived since
    case 'restore': return { ...a.state, messages: [...a.state.messages, ...s.messages.filter((m) => !a.state.messages.some((o) => o.id === m.id))] }
    case 'reset': return { ...fresh(), theme: s.theme }
    case 'synced': {
      const gone = new Set(a.deletes)
      const byId = new Map(a.upserts.map((m) => [m.id, m]))
      // A message already open keeps its decrypted body; its state comes from the server
      const kept = s.messages.filter((m) => !gone.has(m.id)).map((m) => {
        const u = byId.get(m.id)
        if (!u) return m
        byId.delete(m.id)
        return m.bodyLoaded ? { ...u, body: m.body, rich: m.rich, attachments: m.attachments, bodyLoaded: true } : u
      })
      return { ...s, messages: [...byId.values(), ...kept] }
    }
    case 'loaded': return patchMsg(s, a.id, (m) => ({ ...m, ...a.patch }))
    case 'settings': return { ...s, sections: a.sections, rules: a.rules }
  }
}

const THEME = 'vaultspec-mail-theme'

/** A signed-in mailbox: starts empty and fills from the server. Nothing but the theme is kept in this browser. */
function liveStart(): State {
  const theme = localStorage.getItem(THEME)
  return { messages: [], sections: DEFAULT_SECTIONS, rules: [], theme: theme === 'light' || theme === 'dark' ? theme : 'system' }
}

export function useMailStore(live: boolean) {
  const [state, dispatch] = useReducer(reduce, undefined, live ? liveStart : load)
  useEffect(() => {
    if (live) localStorage.setItem(THEME, state.theme)
    else localStorage.setItem(KEY, JSON.stringify(state))
  }, [state, live])
  return [state, dispatch] as const
}

export const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
