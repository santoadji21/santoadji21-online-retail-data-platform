import { describe, expect, it } from 'vitest'
import { CATALOG_TABLES, UNCONTRACTED_MARTS } from './catalog'
import { CATALOG_EN, trCatalog } from './catalogEn'

// Teks katalog yang tampil di UI (bukan identifier): harus punya terjemahan Inggris.
function shown(): string[] {
  const out: string[] = []
  for (const t of CATALOG_TABLES) {
    out.push(t.description, t.purpose, t.limitations)
    for (const c of t.columns) out.push(c.description)
    for (const q of t.quality) out.push(q.description)
  }
  for (const m of UNCONTRACTED_MARTS) out.push(m.description)
  return out.filter((x) => x && x.trim() !== '')
}

describe('terjemahan katalog', () => {
  it('setiap teks yang tampil punya terjemahan Inggris', () => {
    const missing = [...new Set(shown())].filter((x) => !(x in CATALOG_EN))
    expect(missing).toEqual([])
  })
  it('tidak ada terjemahan yatim (kunci yang tidak dipakai katalog)', () => {
    const used = new Set(shown())
    expect(Object.keys(CATALOG_EN).filter((k) => !used.has(k))).toEqual([])
  })
  it('id memakai teks asli, en memakai terjemahan, teks tak dikenal tetap', () => {
    const k = Object.keys(CATALOG_EN)[0]
    expect(trCatalog(k, 'id')).toBe(k)
    expect(trCatalog(k, 'en')).toBe(CATALOG_EN[k])
    expect(trCatalog('xyz', 'en')).toBe('xyz')
  })
})
