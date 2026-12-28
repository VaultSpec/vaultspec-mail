// On-device sorting. Runs after a message is decrypted, so the server never learns a message's section.
// Order: a message you moved by hand, then your rules (top first), then the built-in heuristics.

export type Folder = 'inbox' | 'drafts' | 'sent' | 'archive' | 'spam' | 'trash'

export interface Section {
  id: string
  name: string
  color: string
  /** One of SECTION_ICONS. Missing on sections saved before icons existed: see iconOf(). */
  icon?: string
  description: string
  builtin: boolean
  hidden: boolean
}

export type RuleKind = 'sender' | 'domain' | 'subject'
export type RuleSource = 'you' | 'default'

export interface Rule {
  id: string
  kind: RuleKind
  value: string
  sectionId: string
  source: RuleSource
  enabled: boolean
}

export interface Person { name: string; email: string }

/** A piece of a paragraph: plain text, or a link (drawn as a button when the sender drew one). */
export interface Span { text: string; href?: string; button?: boolean }

export interface Message {
  id: string
  thread?: string
  from: Person
  to: Person[]
  subject: string
  body: string[]
  /** The body with the links of its HTML version, when it has any; for reading only. */
  rich?: Span[][]
  receipt?: [string, string][]
  attachments?: { name: string; size: string; url?: string }[]
  date: string
  unread: boolean
  starred: boolean
  folder: Folder
  /** Sent between VaultSpec addresses: end-to-end encrypted. Otherwise encrypted on arrival. */
  e2e: boolean
  /** Headers the sorter reads (they stay inside the encrypted message). */
  listUnsubscribe?: boolean
  /** Set when you move one message without making a rule. */
  sectionOverride?: string
  /** Came from the Mail server (not sample data). */
  remote?: boolean
  /** The full message has been fetched and decrypted on this device. */
  bodyLoaded?: boolean
  /** Threading headers, so a reply lands in the same conversation elsewhere. */
  messageId?: string | null
  inReplyTo?: string | null
  references?: string[]
  /** Sender checks made when it arrived, and delivery-failure details. */
  auth?: { spf: string | null; dkim: string | null; dmarc: string | null; spoofedVaultSpec: boolean } | null
  bounce?: { recipients: string[]; status: string | null; permanent: boolean } | null
  kind?: 'inbox' | 'sent' | 'draft'
  /** Files picked in Compose, not yet sent (never stored with sample data). */
  files?: File[]
}

export interface Placement { sectionId: string; reason: string; ruleId?: string }

export const PALETTE = ['var(--text)', '#4f7bff', '#34d399', '#22d3ee', '#ffb020', '#ff3d86', '#a3e635', '#ff6a45', '#c084fc', '#ffd23f', '#f472b6']

/** Icons a section can have (stored names, kept from the old Lucide set; drawn with Phosphor). The first six are the built-in sections' own. */
export const SECTION_ICONS = ['user', 'briefcase', 'receipt', 'bell', 'newspaper', 'users', 'tag', 'plane', 'house', 'landmark', 'shopping-bag',
  'graduation-cap', 'heart-pulse', 'code', 'car', 'gamepad-2', 'utensils', 'star'] as const

const BUILTIN_ICONS: Record<string, string> = { primary: 'user', work: 'briefcase', transactional: 'receipt', updates: 'bell', newsletters: 'newspaper', social: 'users' }

/** A section's icon, with a fallback for sections saved before icons (or with one this version doesn't know). */
export const iconOf = (s: Pick<Section, 'id' | 'icon'>): string =>
  s.icon && (SECTION_ICONS as readonly string[]).includes(s.icon) ? s.icon : BUILTIN_ICONS[s.id] ?? 'tag'

export const DEFAULT_SECTIONS: Section[] = [
  { id: 'primary', name: 'Primary', color: 'var(--text)', icon: 'user', description: 'People you know and mail that needs you.', builtin: true, hidden: false },
  { id: 'work', name: 'Work', color: '#4f7bff', icon: 'briefcase', description: 'Colleagues, clients and the tools you work in.', builtin: true, hidden: false },
  { id: 'transactional', name: 'Transactional', color: '#34d399', icon: 'receipt', description: 'Receipts, orders, payments, bookings and sign-in codes.', builtin: true, hidden: false },
  { id: 'updates', name: 'Updates', color: '#22d3ee', icon: 'bell', description: 'Notifications and alerts from services you use.', builtin: true, hidden: false },
  { id: 'newsletters', name: 'Newsletters', color: '#ffb020', icon: 'newspaper', description: 'Mailing lists and newsletters you subscribed to.', builtin: true, hidden: false },
  { id: 'social', name: 'Social', color: '#ff3d86', icon: 'users', description: 'Social networks and community sites.', builtin: true, hidden: false },
]

export const domainOf = (email: string) => email.slice(email.lastIndexOf('@') + 1).toLowerCase()

const VAULTSPEC_DOMAINS = ['vaultspecmail.com', 'vaultspec.me']
export const isVaultSpec = (email: string) => VAULTSPEC_DOMAINS.includes(domainOf(email))

const SOCIAL = ['linkedin.com', 'instagram.com', 'facebookmail.com', 'x.com', 'reddit.com', 'discord.com']
const PAYMENT = ['razorpay.com', 'stripe.com', 'paypal.com', 'paytm.com']
const TRANSACTIONAL_WORDS = /\b(receipt|invoice|order|shipped|delivered|payment|paid|booking|confirmed|statement|refund|otp|verification code|sign-in code|ticket)\b/i
const NOTIFY_LOCAL = /^(no-?reply|notifications?|alerts?|noreply|do-not-reply|updates?)\b/i

function matches(rule: Rule, m: Message) {
  const v = rule.value.trim().toLowerCase()
  if (!v) return false
  if (rule.kind === 'sender') return m.from.email.toLowerCase() === v
  if (rule.kind === 'domain') { const d = domainOf(m.from.email); return d === v || d.endsWith('.' + v) }
  return m.subject.toLowerCase().includes(v)
}

export function ruleText(rule: Rule) {
  if (rule.kind === 'sender') return `Mail from ${rule.value}`
  if (rule.kind === 'domain') return `Mail from anyone at ${rule.value}`
  return `Subject contains “${rule.value}”`
}

export function classify(m: Message, rules: Rule[], sections: Section[], contacts: string[]): Placement {
  const exists = (id: string) => sections.some((s) => s.id === id)
  if (m.sectionOverride && exists(m.sectionOverride)) return { sectionId: m.sectionOverride, reason: 'you moved this message here' }

  for (const r of rules) {
    if (!r.enabled || !exists(r.sectionId) || !matches(r, m)) continue
    const why = r.source === 'you' ? 'of a rule you made' : 'of a built-in rule'
    return { sectionId: r.sectionId, reason: `${why}: ${ruleText(r).replace(/^Mail/, 'mail')}`, ruleId: r.id }
  }

  const d = domainOf(m.from.email)
  const local = m.from.email.split('@')[0]
  if (PAYMENT.includes(d)) return { sectionId: 'transactional', reason: 'it’s a receipt from a payment service' }
  if (SOCIAL.some((s) => d === s || d.endsWith('.' + s))) return { sectionId: 'social', reason: 'it’s from a social network' }
  if (TRANSACTIONAL_WORDS.test(m.subject) && !contacts.includes(m.from.email)) return { sectionId: 'transactional', reason: 'it looks like an order, payment or booking' }
  if (m.listUnsubscribe) return { sectionId: 'newsletters', reason: 'it’s from a mailing list you can unsubscribe from' }
  if (NOTIFY_LOCAL.test(local)) return { sectionId: 'updates', reason: 'it’s an automatic notification' }
  if (contacts.includes(m.from.email)) return { sectionId: 'primary', reason: 'the sender is in your contacts' }
  return { sectionId: 'primary', reason: 'it’s from a person, not a service' }
}

/** A sender rule beats an older rule for the same sender; a new rule goes to the top so it wins. */
export function addRule(rules: Rule[], rule: Rule): Rule[] {
  const rest = rules.filter((r) => !(r.kind === rule.kind && r.value.toLowerCase() === rule.value.toLowerCase()))
  return [rule, ...rest]
}
