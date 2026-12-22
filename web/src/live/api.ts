// Talks to the Mail API with the account's session, refreshing it once when Cloud says it expired.
import { AccountClient, type Session } from '../account'

/** Behind the dev server's proxy locally; same-origin paths in production too. */
export const accounts = new AccountClient({ baseUrl: '/cloud', app: 'mail', device: 'web' })
const MAIL = '/mail-api'

export class MailError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message) }
}

export class MailApi {
  constructor(private session: () => Session, private renewed: (s: Session) => void) {}

  private send(method: string, path: string, body?: unknown) {
    return fetch(MAIL + path, {
      method,
      headers: { authorization: `Bearer ${this.session().accessToken}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  }

  private async go(method: string, path: string, body?: unknown): Promise<Response> {
    let res = await this.send(method, path, body)
    if (res.status === 401) {
      this.renewed(await accounts.refresh(this.session()))
      res = await this.send(method, path, body)
    }
    if (!res.ok) {
      const e = await res.json().catch(() => ({})) as { error?: string; message?: string }
      throw new MailError(res.status, e.error ?? 'error', e.message ?? `Mail returned ${res.status}`)
    }
    return res
  }

  json = async <T>(method: string, path: string, body?: unknown): Promise<T> => (await this.go(method, path, body)).json() as Promise<T>
  bytes = async (path: string): Promise<Uint8Array> => new Uint8Array(await (await this.go('GET', path)).arrayBuffer())
}
