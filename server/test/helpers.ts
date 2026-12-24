import pg from 'pg'
import { buildApp } from '../src/app.ts'
import type { CloudAccount, CloudAccounts } from '../src/cloud.ts'
import { loadConfig } from '../src/config.ts'
import { connect, migrate } from '../src/db.ts'
import { HttpError } from '../src/errors.ts'
import { Storage } from '../src/storage.ts'
import { UsageReporter } from '../src/usage.ts'
import { addressKeyMessage, AAD } from '../src/crypto/vsm.ts'
import { keysToJSON, publicKeysOf, random, seal, sign, utf8 } from '../src/crypto/vsp.ts'
import type { PrivateKeys } from '../src/crypto/vsp.ts'

// The local stack (make up): its Postgres on 5434 and S3 stand-in on 8333. Tests use their own database.
const ADMIN_URL = 'postgres://mail:mail-local@127.0.0.1:5434/mail'
export const TEST_DB_URL = 'postgres://mail:mail-local@127.0.0.1:5434/mail_test'

export const testConfig = loadConfig({
  DATABASE_URL: TEST_DB_URL,
  S3_ENDPOINT: 'http://127.0.0.1:8333', S3_REGION: 'us-east-1', S3_BUCKET: 'vaultspec-mail-test',
  S3_ACCESS_KEY: 'mail', S3_SECRET_KEY: 'mail-local-s3',
  CLOUD_API_URL: 'http://cloud.invalid', LOG_LEVEL: 'silent', INTERNAL_TOKEN: 'test-internal-token-123',
  // Off, so other tests count only their own mail; welcome.test.ts turns it on
  WELCOME_MESSAGE: 'false',
})

/** A stand-in for Cloud: tokens map to accounts. */
export class FakeCloud implements CloudAccounts {
  accounts = new Map<string, CloudAccount>()
  /** Like HttpCloud's short cache: a copy kept per token, returned until a fresh read. Off unless a test turns it on. */
  caching = false
  private copies = new Map<string, CloudAccount>()
  async account(token: string, _ip?: string, opts: { fresh?: boolean } = {}) {
    if (this.caching && !opts.fresh && this.copies.has(token)) return this.copies.get(token)!
    const a = this.accounts.get(token)
    if (a && this.caching) this.copies.set(token, structuredClone(a))
    if (!a) throw new HttpError(401, 'unauthorized', 'Sign in again.')
    return a
  }
  add(token: string, username: string, version = 2, domains = ['vaultspecmail.com']): CloudAccount {
    const account: CloudAccount = {
      id: crypto.randomUUID(), version, username: version >= 2 ? username : null,
      addresses: version >= 2 ? domains.map((d, i) => ({ id: crypto.randomUUID(), address: `${username}@${d}`, active: true, main: i === 0 })) : [],
    }
    this.accounts.set(token, account)
    return account
  }
}

/** Outside mail goes here instead of a relay. Set fail to make the relay refuse. */
export class FakeOutbound {
  sent: { from: string; recipients: string[]; raw: Buffer }[] = []
  fail = false
  async send(m: { from: string; recipients: string[]; raw: Buffer }) {
    if (this.fail) throw new Error('relay down')
    this.sent.push(m)
  }
}

/** driveUrl: report storage to a stand-in Drive at once (no waiting between changes). */
export async function setup(opts: { driveUrl?: string; config?: Partial<typeof testConfig> } = {}) {
  const admin = new pg.Client({ connectionString: ADMIN_URL })
  await admin.connect()
  await admin.query('DROP DATABASE IF EXISTS mail_test WITH (FORCE)')
  await admin.query('CREATE DATABASE mail_test')
  await admin.end()
  const db = connect(TEST_DB_URL)
  await migrate(db)
  const storage = new Storage(testConfig)
  await storage.ensureBucket()
  const cloud = new FakeCloud()
  const outbound = new FakeOutbound()
  const usage = opts.driveUrl ? new UsageReporter(db, { DRIVE_API_URL: opts.driveUrl, DRIVE_INTERNAL_TOKEN: 'drive-test-internal-token' }, 0) : undefined
  const app = buildApp({ config: { ...testConfig, ...opts.config }, db, storage, cloud, outbound, usage })
  await app.ready()
  return { app, db, storage, cloud, outbound, usage, close: async () => { await app.close(); await db.end() } }
}

/** What a device does when Mail is set up for an address: make keys, sign them, seal the private half. */
export async function newAddressKeys(address: string, mailKey = random(32)) {
  const priv: PrivateKeys = { xwing: random(32), ed25519: random(32), mldsa65: random(32) }
  const pub = publicKeysOf(priv)
  const body = {
    publicKeys: keysToJSON(pub),
    signature: sign(priv, addressKeyMessage(address, pub)),
    privateKeys: await seal(mailKey, utf8(JSON.stringify(keysToJSON(priv))), AAD.addressPrivateKeys(address)),
  }
  return { priv, pub, body, mailKey }
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` })
