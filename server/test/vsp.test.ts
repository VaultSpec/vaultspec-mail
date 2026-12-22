import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as V from '../src/crypto/vsp.ts'

const h = (s: string) => Uint8Array.from(Buffer.from(s, 'hex'))
const hx = (b: Uint8Array) => Buffer.from(b).toString('hex')
const xw = JSON.parse(readFileSync(new URL('./vectors/xwing-vectors.json', import.meta.url), 'utf8'))

describe('the Pass primitives copied into Mail', () => {
  it('match the X-Wing test vectors', () => {
    for (const v of xw.vectors) {
      expect(hx(V.xwingPublicKey(h(v.sk)))).toBe(v.pk)
      const { ss, ct } = V.xwingEncapsulate(h(v.pk), h(v.eseed))
      expect(hx(ct)).toBe(v.ct)
      expect(hx(ss)).toBe(v.ss)
      expect(hx(V.xwingDecapsulate(h(v.sk), h(v.ct)))).toBe(v.ss)
    }
  })
})
