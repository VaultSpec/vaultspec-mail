import type { Config } from './config.ts'
import type { Db } from './db.ts'

/** What Mail stores for an account: every message not deleted for good, as stored (encrypted body and sealed fields). */
export async function mailBytes(db: Db, userId: string): Promise<number> {
  const { rows } = await db.query(
    `SELECT COALESCE(SUM(size + octet_length(summary::text) + octet_length(wrapped_keys::text) + COALESCE(octet_length(state::text), 0)), 0) AS n
     FROM messages WHERE user_id = $1 AND deleted_at IS NULL`, [userId])
  return Number(rows[0].n)
}

/** Drive's answer: one storage number for Drive and Mail, against the account's plan */
export interface Standing {
  used: number; limit: number; drive: number; mail: number; plan: string
  fullSince: string | null; mailBouncesFrom: string | null; mailAccepts: boolean
}

/**
 * Tells Drive how much Mail stores for an account, so Drive and Mail share one storage number. Changes that come
 * close together are sent once; Drive keeps the last total it was told. Off when DRIVE_API_URL isn't set.
 */
export class UsageReporter {
  private timers = new Map<string, NodeJS.Timeout>()
  constructor(private db: Db, private config: Pick<Config, 'DRIVE_API_URL' | 'DRIVE_INTERNAL_TOKEN'>, private delayMs = 2000,
    private onError: (err: unknown) => void = () => {}) {}

  changed(userId: string) {
    if (!this.config.DRIVE_API_URL) return
    clearTimeout(this.timers.get(userId))
    this.timers.set(userId, setTimeout(() => {
      this.timers.delete(userId)
      this.report(userId).catch(this.onError)
    }, this.delayMs).unref())
  }

  private standings = new Map<string, { at: number; value: Standing }>()

  /**
   * The account's shared storage, from Drive: the numbers for the Mail app, and whether new mail is still taken.
   * Cached for a minute, since Haraka asks for every recipient. Null when Drive isn't set up or can't be reached.
   */
  async standing(userId: string, maxAgeMs = 60_000): Promise<Standing | null> {
    if (!this.config.DRIVE_API_URL) return null
    const known = this.standings.get(userId)
    if (known && Date.now() - known.at < maxAgeMs) return known.value
    try {
      const r = await fetch(`${this.config.DRIVE_API_URL.replace(/\/$/, '')}/internal/usage/${userId}`, {
        headers: { authorization: `Bearer ${this.config.DRIVE_INTERNAL_TOKEN}` }, signal: AbortSignal.timeout(2000),
      })
      if (!r.ok) return null
      const value = await r.json() as Standing
      this.standings.set(userId, { at: Date.now(), value })
      if (this.standings.size > 10_000) this.standings.delete(this.standings.keys().next().value!)
      return value
    } catch { return null }
  }

  async report(userId: string) {
    const bytes = await mailBytes(this.db, userId)
    const r = await fetch(`${this.config.DRIVE_API_URL!.replace(/\/$/, '')}/internal/usage/${userId}/mail`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${this.config.DRIVE_INTERNAL_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ bytes }),
      signal: AbortSignal.timeout(5000),
    })
    if (!r.ok) throw new Error(`Drive refused the usage report: ${r.status}`)
    this.standings.delete(userId)
    return bytes
  }
}
