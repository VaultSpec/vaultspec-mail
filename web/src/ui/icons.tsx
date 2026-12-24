/**
 * Mail's icons: Phosphor (MIT, https://phosphoricons.com), regular weight, the same family as Pass's item icons and
 * the Android app's Ph.kt. Exported under the names the screens already use, so a screen reads `<Inbox />` and gets
 * Phosphor's tray. A `fill` other than "none" (a starred star) draws the filled weight.
 */
import type { ComponentType, CSSProperties } from 'react'
import type { IconProps, IconWeight } from '@phosphor-icons/react'
import {
  Airplane, Archive as PhArchive, ArrowBendUpLeft, ArrowCounterClockwise, ArrowDown as PhArrowDown, ArrowLeft as PhArrowLeft,
  ArrowRight as PhArrowRight, ArrowUUpLeft, ArrowUp as PhArrowUp, At, Bank, Bell as PhBell, Briefcase as PhBriefcase, Car as PhCar,
  Check as PhCheck, Code as PhCode, Compass as PhCompass, DownloadSimple, EnvelopeOpen, Eye as PhEye, EyeSlash, FileText as PhFileText,
  ForkKnife, GameController, Gear as PhGear, Globe as PhGlobe, GraduationCap as PhGraduationCap, Heartbeat, House as PhHouse, Info as PhInfo,
  Key, List, Lock as PhLock, MagnifyingGlass, Minus as PhMinus, Monitor as PhMonitor, Moon as PhMoon, Newspaper as PhNewspaper,
  PaperPlaneRight, Paperclip as PhPaperclip, PencilSimple, PencilSimpleLine, Plus as PhPlus, Receipt as PhReceipt, ShieldCheck as PhShieldCheck,
  ShieldWarning, ShoppingBag as PhShoppingBag, SignOut, SlidersHorizontal as PhSliders, Star as PhStar, Sun as PhSun, Tag as PhTag, Trash,
  Tray, User as PhUser, Users as PhUsers, WarningOctagon, X as PhX,
} from '@phosphor-icons/react'

type Props = {
  size?: number | string
  color?: string
  /** Lucide's prop; Phosphor's regular weight has its own fixed stroke, so this is ignored. */
  strokeWidth?: number
  fill?: string
  weight?: IconWeight
  className?: string
  style?: CSSProperties
  'aria-label'?: string
  'aria-hidden'?: boolean | 'true' | 'false'
}
export type IconType = ComponentType<Props>
/** The old name, kept for the section-icon table. */
export type LucideIcon = IconType

function wrap(Ph: ComponentType<IconProps>, name: string): IconType {
  function Icon({ size = 24, strokeWidth: _s, fill, weight, ...rest }: Props) {
    const w: IconWeight = weight ?? (fill && fill !== 'none' ? 'fill' : 'regular')
    return <Ph size={size} weight={w} aria-hidden={rest['aria-label'] ? undefined : true} {...rest} />
  }
  Icon.displayName = name
  return Icon
}

export const Archive = wrap(PhArchive, 'Archive')
export const ArrowDown = wrap(PhArrowDown, 'ArrowDown')
export const ArrowLeft = wrap(PhArrowLeft, 'ArrowLeft')
export const ArrowRight = wrap(PhArrowRight, 'ArrowRight')
export const ArrowUp = wrap(PhArrowUp, 'ArrowUp')
export const AtSign = wrap(At, 'AtSign')
export const Bell = wrap(PhBell, 'Bell')
export const Briefcase = wrap(PhBriefcase, 'Briefcase')
export const Car = wrap(PhCar, 'Car')
export const Check = wrap(PhCheck, 'Check')
export const Code = wrap(PhCode, 'Code')
export const Compass = wrap(PhCompass, 'Compass')
export const Download = wrap(DownloadSimple, 'Download')
export const Eye = wrap(PhEye, 'Eye')
export const EyeOff = wrap(EyeSlash, 'EyeOff')
export const FileText = wrap(PhFileText, 'FileText')
export const Gamepad2 = wrap(GameController, 'Gamepad2')
export const Globe = wrap(PhGlobe, 'Globe')
export const GraduationCap = wrap(PhGraduationCap, 'GraduationCap')
export const HeartPulse = wrap(Heartbeat, 'HeartPulse')
export const House = wrap(PhHouse, 'House')
export const Inbox = wrap(Tray, 'Inbox')
export const Info = wrap(PhInfo, 'Info')
export const KeyRound = wrap(Key, 'KeyRound')
export const Landmark = wrap(Bank, 'Landmark')
export const Lock = wrap(PhLock, 'Lock')
export const LogOut = wrap(SignOut, 'LogOut')
export const MailOpen = wrap(EnvelopeOpen, 'MailOpen')
export const Menu = wrap(List, 'Menu')
export const Minus = wrap(PhMinus, 'Minus')
export const Monitor = wrap(PhMonitor, 'Monitor')
export const Moon = wrap(PhMoon, 'Moon')
export const Newspaper = wrap(PhNewspaper, 'Newspaper')
export const OctagonAlert = wrap(WarningOctagon, 'OctagonAlert')
export const Paperclip = wrap(PhPaperclip, 'Paperclip')
export const PenLine = wrap(PencilSimpleLine, 'PenLine')
export const Pencil = wrap(PencilSimple, 'Pencil')
export const Plane = wrap(Airplane, 'Plane')
export const Plus = wrap(PhPlus, 'Plus')
export const Receipt = wrap(PhReceipt, 'Receipt')
export const Reply = wrap(ArrowBendUpLeft, 'Reply')
export const RotateCcw = wrap(ArrowCounterClockwise, 'RotateCcw')
export const Search = wrap(MagnifyingGlass, 'Search')
export const Send = wrap(PaperPlaneRight, 'Send')
export const Settings = wrap(PhGear, 'Settings')
export const ShieldAlert = wrap(ShieldWarning, 'ShieldAlert')
export const ShieldCheck = wrap(PhShieldCheck, 'ShieldCheck')
export const ShoppingBag = wrap(PhShoppingBag, 'ShoppingBag')
export const SlidersHorizontal = wrap(PhSliders, 'SlidersHorizontal')
export const Star = wrap(PhStar, 'Star')
export const Sun = wrap(PhSun, 'Sun')
export const Tag = wrap(PhTag, 'Tag')
export const Trash2 = wrap(Trash, 'Trash2')
export const Undo2 = wrap(ArrowUUpLeft, 'Undo2')
export const User = wrap(PhUser, 'User')
export const Users = wrap(PhUsers, 'Users')
export const Utensils = wrap(ForkKnife, 'Utensils')
export const X = wrap(PhX, 'X')
