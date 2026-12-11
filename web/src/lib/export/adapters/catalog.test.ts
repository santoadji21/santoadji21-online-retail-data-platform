import { describe, expect, it } from 'vitest'
import { CATALOG_TABLES } from '../../../catalog/catalog'
import { catalogTable } from './catalog'

const tbl = CATALOG_TABLES[0]
const ctx = { lang: 'id' as const, now: new Date('2026-12-11T10:30:00Z') }

describe('catalogTable', () => {
  const t = catalogTable(tbl, ctx)
  it('satu baris per kolom, lima kolom, nama berkas dari nama tabel', () => {
    expect(t.rows).toHaveLength(tbl.columns.length)
    expect(t.columns).toHaveLength(5)
    expect(t.filename).toBe(`retail-katalog-${tbl.name.replace(/_/g, '-')}`)
    expect(t.title).toBe(`Kolom tabel ${tbl.name}`)
    expect(t.rows[0].name).toBe(tbl.columns[0].name)
  })
  it('semua kolom bertipe teks', () => {
    expect(t.columns.every((c) => c.type === 'text')).toBe(true)
  })
  it('kunci primer dan wajib ditandai; en memakai kata Inggris', () => {
    const pk = tbl.columns.findIndex((c) => c.primaryKey)
    if (pk >= 0) expect(t.rows[pk].key).toContain('Primer')
    const en = catalogTable(tbl, { ...ctx, lang: 'en' })
    expect(en.title).toBe(`Columns of table ${tbl.name}`)
    if (pk >= 0) expect(en.rows[pk].key).toContain('Primary')
  })
  it('tanpa Customer ID di semua tabel katalog', () => {
    for (const x of CATALOG_TABLES) expect(JSON.stringify(catalogTable(x, ctx))).not.toMatch(/customerId/)
  })
})
