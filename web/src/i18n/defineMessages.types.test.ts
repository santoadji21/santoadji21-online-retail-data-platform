import { describe, expect, it } from 'vitest'
import { defineMessages } from './core'

/** Tes tingkat tipe: diperiksa oleh `tsc` (npm run typecheck); baris `@ts-expect-error` gagal bila galat kompilasi hilang. */
describe('defineMessages (tipe)', () => {
  it('kunci identik diterima', () => {
    const m = defineMessages({ id: { a: 'a' }, en: { a: 'a' } })
    expect(m.en.a).toBe('a')
  })

  it('kunci kurang di en ditolak', () => {
    // @ts-expect-error en kekurangan kunci b
    defineMessages({ id: { a: 'a', b: 'b' }, en: { a: 'a' } })
  })

  it('kunci berlebih di en ditolak (literal)', () => {
    // @ts-expect-error en punya kunci c yang tidak ada di id
    defineMessages({ id: { a: 'a' }, en: { a: 'a', c: 'c' } })
  })

  it('kunci berlebih di en ditolak saat en dilewatkan sebagai variabel', () => {
    const en = { a: 'a', c: 'c' }
    // @ts-expect-error en (variabel) punya kunci c yang tidak ada di id
    defineMessages({ id: { a: 'a' }, en })
  })

  it('id kosong sementara en berisi kunci ditolak', () => {
    // @ts-expect-error id tidak punya kunci milik en
    defineMessages({ id: {}, en: { a: 'a' } })
  })
})
