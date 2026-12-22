import nodemailer from 'nodemailer'
import { AccountClient } from '../../../vaultspec-account/client/src/index.ts'
import { loadConfig } from '../src/config.ts'
import { connect } from '../src/db.ts'
import { Storage } from '../src/storage.ts'
import { newAddressKeys } from '../test/helpers.ts'

export const CLOUD = process.env.CLOUD_API_URL ?? 'http://127.0.0.1:8095'
export const API = process.env.MAIL_API_URL ?? 'http://127.0.0.1:8097'

// The stack's own database and S3 stand-in, read directly to check what's at rest
export const stackConfig = loadConfig({
  DATABASE_URL: 'postgres://mail:mail-local@127.0.0.1:5434/mail',
  S3_ENDPOINT: 'http://127.0.0.1:8333', S3_REGION: 'us-east-1', S3_BUCKET: 'vaultspec-mail',
  S3_ACCESS_KEY: 'mail', S3_SECRET_KEY: 'mail-local-s3', CLOUD_API_URL: CLOUD, INTERNAL_TOKEN: 'unused-in-e2e-tests',
})
export const stackDb = () => connect(stackConfig.DATABASE_URL)
export const stackStorage = () => new Storage(stackConfig)

export async function api(path: string, token: string, init: RequestInit = {}) {
  const r = await fetch(API + path, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...init.headers } })
  const body = r.headers.get('content-type')?.includes('json') ? await r.json() : await r.arrayBuffer()
  return { status: r.status, body }
}

/** A new local Cloud account with Mail set up on its main address, the way a device would do it. */
export async function newMailUser(prefix: string) {
  const accounts = new AccountClient({ baseUrl: CLOUD, app: 'mail', device: 'web' })
  const name = `${prefix}.${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`
  const made = await accounts.signUp({ name, domain: 'vaultspecmail.com', password: `local test password ${name}` })
  const address = `${name}@vaultspecmail.com`
  const keys = await newAddressKeys(address)
  const put = await api(`/v1/addresses/${address}/key`, made.session.accessToken, { method: 'PUT', body: JSON.stringify(keys.body) })
  if (put.status !== 200) throw new Error(`key registration failed: ${put.status} ${JSON.stringify(put.body)}`)
  return { name, address, token: made.session.accessToken, accountId: made.account.id as string, keys, accounts }
}

export const smtp = () => nodemailer.createTransport({ host: '127.0.0.1', port: 2525, secure: false, ignoreTLS: true, tls: { rejectUnauthorized: false } })
