import type { Config } from './config.ts'
import type { Db } from './db.ts'

/** What Mail stores for an account: every message not deleted for good, as stored (encrypted body and sealed fields). */
export async function mailBytes(db: Db, userId: string): Promise<number> {
  const { rows } = await db.query(
    `SELECT COALESCE(SUM(size + octet_length(summary::text) + octet_length(wrapped_keys::text) + COALESCE(octet_length(state::text), 0)), 0) AS n
     FROM messages WHERE user_id = $1 AND deleted_at IS NULL`, [userId])
  return Number(rows[0].n)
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

  async report(userId: string) {
    const bytes = await mailBytes(this.db, userId)
    const r = await fetch(`${this.config.DRIVE_API_URL!.replace(/\/$/, '')}/internal/usage/${userId}/mail`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${this.config.DRIVE_INTERNAL_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ bytes }),
      signal: AbortSignal.timeout(5000),
    })
    if (!r.ok) throw new Error(`Drive refused the usage report: ${r.status}`)
    return bytes
  }
}
