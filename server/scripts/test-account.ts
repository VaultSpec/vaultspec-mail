// LOCAL ONLY: makes a throwaway account on the local Cloud (127.0.0.1:8095) for trying the web app, and writes its
// sign-in to ../.local/test-account.json (git-ignored). Never point this at the live Cloud.
import { writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { AccountClient } from '../../../vaultspec-account/client/src/index.ts'

const cloud = process.env.CLOUD_API_URL ?? 'http://127.0.0.1:8095'
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(cloud)) throw new Error('Local Cloud only')

const accounts = new AccountClient({ baseUrl: cloud, app: 'mail', device: 'web' })
const name = `mailtest.${Date.now().toString(36)}`
const password = randomBytes(12).toString('base64url')
const made = await accounts.signUp({ name, domain: 'vaultspecmail.com', password })
const out = new URL('../../.local/test-account.json', import.meta.url)
writeFileSync(out, JSON.stringify({ username: name, address: `${name}@vaultspecmail.com`, password, accountId: made.account.id }, null, 2) + '\n', { mode: 0o600 })
console.log(`Made ${name}@vaultspecmail.com; sign-in saved to .local/test-account.json`)
