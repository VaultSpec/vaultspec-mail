import { useId } from 'react'
import { Bell, Briefcase, Car, Code, Gamepad2, GraduationCap, HeartPulse, House, Landmark, Newspaper, Plane, Receipt, ShoppingBag, Star, Tag, User, Users, Utensils, type LucideIcon } from 'lucide-react'
import { iconOf, type Section } from '../sorter'

const BARS: [number, number, number][] = [
  [19, 37, 34], [25, 33, 42], [31, 28, 52], [37, 23, 62], [43, 18, 72], [49, 15, 78],
  [55, 15, 78], [61, 18, 72], [67, 23, 62], [73, 28, 52], [79, 33, 42], [85, 37, 34],
]

/** The VaultSpec Mail icon: the twelve-bar mark with an envelope cut out, on violet. Same as /landing/mail.svg. */
export function Logo({ size = 30 }: { size?: number }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg width={size} height={size} viewBox="0 0 108 108" aria-hidden="true">
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5B6CFF" /><stop offset="1" stopColor="#A24DFF" /></linearGradient>
        <mask id={`m${id}`}>
          <rect width="108" height="108" fill="#fff" />
          <g fill="none" stroke="#000" strokeWidth="4.5" strokeLinejoin="round" strokeLinecap="round">
            <rect x="31" y="38" width="46" height="32" rx="4" />
            <path d="M33 41 L54 57 L75 41" />
          </g>
        </mask>
      </defs>
      <rect width="108" height="108" rx="24.3" fill={`url(#g${id})`} />
      <g fill="#fff" mask={`url(#m${id})`}>
        {BARS.map(([x, y, h]) => <rect key={x} x={x} y={y} width="4" height={h} rx="2" />)}
      </g>
    </svg>
  )
}

const TONES = ['#5b4b8a', '#2f6b55', '#8a5a3c', '#3c5f8a', '#8a3c5f', '#5f6b2f', '#3c7a8a', '#7a4b2f']

export function Avatar({ name, email, large }: { name: string; email: string; large?: boolean }) {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/)
  const initials = ((words[0]?.[0] || '') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase() || email[0].toUpperCase()
  let h = 0
  for (const c of email) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return <span className={`avatar${large ? ' lg' : ''}`} style={{ background: TONES[h % TONES.length] }} aria-hidden="true">{initials}</span>
}

/** Lucide components for SECTION_ICONS (sorter.ts), by name. */
export const SECTION_ICON: Record<string, LucideIcon> = {
  user: User, briefcase: Briefcase, receipt: Receipt, bell: Bell, newspaper: Newspaper, users: Users, tag: Tag, plane: Plane, house: House,
  landmark: Landmark, 'shopping-bag': ShoppingBag, 'graduation-cap': GraduationCap, 'heart-pulse': HeartPulse, code: Code, car: Car,
  'gamepad-2': Gamepad2, utensils: Utensils, star: Star,
}

/** A section's icon in its own ink. Always shown next to the section's name, so it's decoration for screen readers. */
export function SectionMark({ section, large }: { section?: Section; large?: boolean }) {
  const Icon = section ? SECTION_ICON[iconOf(section)] ?? Tag : Tag
  return <span className={`mark${large ? ' lg' : ''}`} style={{ ['--c' as string]: section?.color || 'var(--faint)' }} aria-hidden="true">
    <Icon size={large ? 18 : 16} strokeWidth={2.1} />
  </span>
}

export function when(iso: string, long = false) {
  const d = new Date(iso), now = new Date()
  const days = Math.floor((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000)
  const time = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
  if (long) return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`
  if (days === 0) return time
  if (days === 1) return 'Yesterday'
  if (days < 7) return d.toLocaleDateString('en-GB', { weekday: 'short' })
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
