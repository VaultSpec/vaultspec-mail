import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Deps } from './app.ts'
import { bearer, signedIn } from './auth.ts'
import { addressKeyMessage } from './crypto/vsm.ts'
import { fingerprint, unb64, verify } from './crypto/vsp.ts'
import { HttpError } from './errors.ts'
import { welcomeOnce } from './welcome.ts'

const b64url = z.string().regex(/^[A-Za-z0-9_-]+$/).max(8192)
const publicKeysField = z.object({ v: z.literal(1), xwing: b64url, ed25519: b64url, mldsa65: b64url }).strict()
const signatureField = z.object({ v: z.literal(1), ed25519: b64url, mldsa65: b64url }).strict()
const envelopeField = z.object({ v: z.literal(1), n: b64url, c: b64url.max(65536) }).strict()
const addressField = z.string().max(254).transform((s) => s.trim().toLowerCase()).pipe(z.string().regex(/^[^@\s]+@[^@\s]+$/))

export function keyRoutes(app: FastifyInstance, deps: Deps) {
  const auth = signedIn(deps.cloud)

  // Register (or replace) the key pair of one of your addresses. The private keys arrive sealed on the device.
  app.put('/v1/addresses/:address/key', { preHandler: auth }, async (request) => {
    let account = request.account!
    const { address } = z.object({ address: addressField }).parse(request.params)
    const body = z.object({ publicKeys: publicKeysField, signature: signatureField, privateKeys: envelopeField }).strict().parse(request.body)

    let mine = account.addresses.find((a) => a.address === address)
    // An alias added in Settings a moment ago isn't in the cached account yet: ask Cloud once more before refusing
    if (!mine?.active) {
      account = await deps.cloud.account(bearer(request)!, request.ip, { fresh: true })
      request.account = account
      mine = account.addresses.find((a) => a.address === address)
    }
    if (!mine || !mine.active) throw new HttpError(403, 'not_your_address', "That address isn't one of yours.")

    const pub = { xwing: unb64(body.publicKeys.xwing), ed25519: unb64(body.publicKeys.ed25519), mldsa65: unb64(body.publicKeys.mldsa65) }
    if (pub.xwing.length !== 1216 || pub.ed25519.length !== 32 || pub.mldsa65.length !== 1952) {
      throw new HttpError(400, 'bad_keys', 'Those keys have the wrong size.')
    }
    if (!verify(pub, addressKeyMessage(address, pub), body.signature)) {
      throw new HttpError(400, 'bad_signature', "The keys aren't signed by themselves.")
    }

    const client = await deps.db.connect()
    try {
      await client.query('BEGIN')
      await client.query('UPDATE address_keys SET active = false, replaced_at = now() WHERE address = $1 AND active', [address])
      const { rows } = await client.query(
        `INSERT INTO address_keys (user_id, address, public_keys, fingerprint, signature, private_keys)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [account.id, address, body.publicKeys, fingerprint(pub), body.signature, body.privateKeys],
      )
      await client.query('COMMIT')
      // A first inbox gets its welcome (only once per account)
      await welcomeOnce(deps, account, address, request.log)
      return { id: rows[0].id as string, address, fingerprint: fingerprint(pub) }
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
  })

  // Every key of yours, replaced ones included (older mail is wrapped to them), with the sealed private keys.
  // An alias turned off in Settings: once Cloud confirms it is off, its keys stop being used, so mail to it is refused
  // and it leaves the key directory. Older keys stay stored, so mail that already arrived still opens. Turning the
  // alias on again makes new keys.
  app.post('/v1/addresses/:address/off', { preHandler: auth }, async (request) => {
    const { address } = z.object({ address: addressField }).parse(request.params)
    const account = await deps.cloud.account(bearer(request)!, request.ip, { fresh: true })
    const entry = account.addresses.find((a) => a.address === address)
    if (!entry) throw new HttpError(403, 'not_your_address', "That address isn't one of yours.")
    if (entry.active) throw new HttpError(409, 'address_on', 'That address is still on. Turn it off in Settings first.')
    const { rowCount } = await deps.db.query(
      'UPDATE address_keys SET active = false, replaced_at = now() WHERE address = $1 AND user_id = $2 AND active',
      [address, account.id],
    )
    return { ok: true, keysTurnedOff: rowCount ?? 0 }
  })

  app.get('/v1/keys', { preHandler: auth }, async (request) => {
    const { rows } = await deps.db.query(
      `SELECT id, address, public_keys, fingerprint, private_keys, active, created_at
       FROM address_keys WHERE user_id = $1 ORDER BY created_at`,
      [request.account!.id],
    )
    return {
      keys: rows.map((r) => ({
        id: r.id, address: r.address, publicKeys: r.public_keys, fingerprint: r.fingerprint,
        privateKeys: r.private_keys, active: r.active, createdAt: r.created_at,
      })),
    }
  })

  // Public lookup, to encrypt mail to a VaultSpec address. Only public keys and their self-signature.
  app.get('/v1/directory', { preHandler: auth }, async (request) => {
    const { address } = z.object({ address: addressField }).parse(request.query)
    const { rows } = await deps.db.query(
      'SELECT id, public_keys, fingerprint, signature FROM address_keys WHERE address = $1 AND active',
      [address],
    )
    if (!rows.length) throw new HttpError(404, 'no_key', 'That address has no VaultSpec Mail key.')
    const r = rows[0]
    return { id: r.id, address, publicKeys: r.public_keys, fingerprint: r.fingerprint, signature: r.signature }
  })
}
