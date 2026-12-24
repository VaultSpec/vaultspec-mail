import type { Config } from './config.ts'

/**
 * Role addresses that mail standards and providers expect on every domain: postmaster (RFC 5321), abuse (RFC 2142),
 * the DMARC and TLS reporting addresses named in DNS, and support (on the website and in VaultSpec's emails). Nobody can take these as usernames (Cloud reserves them), so
 * they have no mailbox of their own: mail for them goes to ROLE_MAILBOX, one of VaultSpec's own Mail addresses.
 * Compared like usernames (spec §2.2, §2.5): case, . - _ and a +tag don't matter.
 */
export const ROLE_NAMES = ['postmaster', 'abuse', 'dmarc', 'tlsreports', 'support'] as const
const DOMAINS = ['vaultspecmail.com', 'vaultspec.me']

/** The role an address is for, or null. */
export function roleOf(address: string): (typeof ROLE_NAMES)[number] | null {
  const a = address.trim().toLowerCase()
  const at = a.lastIndexOf('@')
  if (at < 1 || !DOMAINS.includes(a.slice(at + 1))) return null
  const local = a.slice(0, at).split('+')[0].replace(/[._-]/g, '')
  return (ROLE_NAMES as readonly string[]).includes(local) ? local as (typeof ROLE_NAMES)[number] : null
}

/** The mailbox that takes mail for an address: ROLE_MAILBOX for a role address, else the address itself. */
export function mailboxFor(address: string, config: Pick<Config, 'ROLE_MAILBOX'>): string {
  const a = address.trim().toLowerCase()
  return roleOf(a) && config.ROLE_MAILBOX ? config.ROLE_MAILBOX : a
}
