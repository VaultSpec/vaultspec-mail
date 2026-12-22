import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { bearer, newAddressKeys, setup } from './helpers.ts'

let t: Awaited<ReturnType<typeof setup>>
beforeAll(async () => { t = await setup() })
afterAll(async () => { await t.close() })

const internal = { authorization: 'Bearer test-internal-token-123' }

describe('the key directory', () => {
  it('registers a key for your own address, publishes only the public half, and opens the address for mail', async () => {
    t.cloud.add('tok-alice', 'alice')
    const k = await newAddressKeys('alice@vaultspecmail.com')
    const before = await t.app.inject({ url: '/internal/recipient?address=alice@vaultspecmail.com', headers: internal })
    expect(before.statusCode).toBe(404)

    const put = await t.app.inject({ method: 'PUT', url: '/v1/addresses/Alice@VaultSpecMail.com/key', headers: bearer('tok-alice'), payload: k.body })
    expect(put.statusCode).toBe(200)
    expect(put.json().address).toBe('alice@vaultspecmail.com')

    const after = await t.app.inject({ url: '/internal/recipient?address=ALICE@vaultspecmail.com', headers: internal })
    expect(after.statusCode).toBe(200)

    t.cloud.add('tok-bob', 'bob')
    const look = await t.app.inject({ url: '/v1/directory?address=alice@vaultspecmail.com', headers: bearer('tok-bob') })
    expect(look.statusCode).toBe(200)
    expect(look.json().publicKeys).toEqual(k.body.publicKeys)
    expect(look.json()).not.toHaveProperty('privateKeys')

    const mine = await t.app.inject({ url: '/v1/keys', headers: bearer('tok-alice') })
    expect(mine.json().keys).toHaveLength(1)
    expect(mine.json().keys[0].privateKeys).toEqual(k.body.privateKeys)
    const theirs = await t.app.inject({ url: '/v1/keys', headers: bearer('tok-bob') })
    expect(theirs.json().keys).toHaveLength(0)
  })

  it("refuses someone else's address, unsigned keys, and keys signed for another address", async () => {
    t.cloud.add('tok-carol', 'carol')
    const forDave = await newAddressKeys('dave@vaultspecmail.com')
    const r1 = await t.app.inject({ method: 'PUT', url: '/v1/addresses/dave@vaultspecmail.com/key', headers: bearer('tok-carol'), payload: forDave.body })
    expect(r1.statusCode).toBe(403)
    expect(r1.json().error).toBe('not_your_address')

    const r2 = await t.app.inject({ method: 'PUT', url: '/v1/addresses/carol@vaultspecmail.com/key', headers: bearer('tok-carol'), payload: forDave.body })
    expect(r2.statusCode).toBe(400)
    expect(r2.json().error).toBe('bad_signature')

    const other = await newAddressKeys('carol@vaultspecmail.com')
    const r3 = await t.app.inject({ method: 'PUT', url: '/v1/addresses/carol@vaultspecmail.com/key', headers: bearer('tok-carol'),
      payload: { ...other.body, signature: forDave.body.signature } })
    expect(r3.statusCode).toBe(400)
  })

  it('replacing a key keeps the old one for older mail, with only one active', async () => {
    t.cloud.add('tok-erin', 'erin')
    const a = await newAddressKeys('erin@vaultspecmail.com')
    const b = await newAddressKeys('erin@vaultspecmail.com')
    await t.app.inject({ method: 'PUT', url: '/v1/addresses/erin@vaultspecmail.com/key', headers: bearer('tok-erin'), payload: a.body })
    await t.app.inject({ method: 'PUT', url: '/v1/addresses/erin@vaultspecmail.com/key', headers: bearer('tok-erin'), payload: b.body })
    const keys = (await t.app.inject({ url: '/v1/keys', headers: bearer('tok-erin') })).json().keys
    expect(keys.map((k: { active: boolean }) => k.active)).toEqual([false, true])
    const look = await t.app.inject({ url: '/v1/directory?address=erin@vaultspecmail.com', headers: bearer('tok-erin') })
    expect(look.json().publicKeys).toEqual(b.body.publicKeys)
  })

  it('needs a version 2 account, a sign-in, and the internal token', async () => {
    t.cloud.add('tok-old', 'old', 1)
    expect((await t.app.inject({ url: '/v1/keys', headers: bearer('tok-old') })).json().error).toBe('mail_needs_v2')
    expect((await t.app.inject({ url: '/v1/keys' })).statusCode).toBe(401)
    expect((await t.app.inject({ url: '/internal/recipient?address=a@b.c', headers: bearer('wrong') })).statusCode).toBe(401)
  })
})
