// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { buildPdf, formatCell } from './pdf'
import type { ExportTable } from './types'

const base: ExportTable = {
  title: 'Produk teratas',
  filename: 'retail-produk',
  meta: [
    { label: 'Mata uang', value: 'GBP' },
    { label: 'Periode', value: '2011-01-01 sampai 2011-11-30' },
  ],
  columns: [
    { key: 'name', header: 'Nama', type: 'text' },
    { key: 'rev', header: 'Revenue', type: 'money' },
    { key: 'orders', header: 'Pesanan', type: 'integer' },
    { key: 'share', header: 'Porsi', type: 'percent' },
  ],
  rows: [{ name: 'Mug', rev: '17068582.72', orders: 1234, share: 12.5 }],
}
const many = (n: number): ExportTable => ({
  ...base,
  rows: Array.from({ length: n }, (_, i) => ({ name: `Produk ${i}`, rev: '10.00', orders: i, share: 1 })),
})
const labels = { page: (n: number, total: number) => `Halaman ${n} dari ${total}` }

describe('formatCell', () => {
  it('uang: pound dengan pemisah sesuai bahasa', () => {
    expect(formatCell('17068582.72', 'money', 'id')).toBe('£17.068.582,72')
    expect(formatCell('17068582.72', 'money', 'en')).toBe('£17,068,582.72')
  })
  it('bilangan bulat dan persen', () => {
    expect(formatCell(1234, 'integer', 'id')).toBe('1.234')
    expect(formatCell(12.5, 'percent', 'id')).toBe('12,5%')
    expect(formatCell(12.5, 'percent', 'en')).toBe('12.5%')
  })
  it('decimal dua desimal dan number umum', () => {
    expect(formatCell(6.6, 'decimal', 'id')).toBe('6,60')
    expect(formatCell('17068582.72', 'number', 'en')).toBe('17,068,582.72')
    expect(formatCell('1067371', 'number', 'id')).toBe('1.067.371')
  })
  it('teks, tanggal, dan null', () => {
    expect(formatCell('Mug', 'text', 'id')).toBe('Mug')
    expect(formatCell('2011-12-09', 'date', 'id')).toBe('2011-12-09')
    expect(formatCell(null, 'money', 'id')).toBe('')
  })
})

describe('buildPdf', () => {
  it('menghasilkan PDF valid yang memuat judul, meta, dan isi sel', async () => {
    const doc = await buildPdf(base, { lang: 'id', labels, compress: false })
    const raw = doc.output()
    expect(raw.startsWith('%PDF')).toBe(true)
    expect(raw).toContain('Produk teratas')
    expect(raw).toContain('Mata uang')
    expect(raw).toContain('17.068.582,72')
    expect(doc.getNumberOfPages()).toBe(1)
  })
  it('landscape bila kolom lebih dari enam, portrait sebaliknya', async () => {
    const wide: ExportTable = {
      ...base,
      columns: Array.from({ length: 7 }, (_, i) => ({ key: `c${i}`, header: `K${i}`, type: 'text' as const })),
      rows: [{}],
    }
    const w = await buildPdf(wide, { lang: 'id', labels })
    const p = await buildPdf(base, { lang: 'id', labels })
    expect(w.internal.pageSize.getWidth()).toBeGreaterThan(w.internal.pageSize.getHeight())
    expect(p.internal.pageSize.getWidth()).toBeLessThan(p.internal.pageSize.getHeight())
  })
  it('tabel panjang dipecah ke beberapa halaman dengan nomor halaman', async () => {
    const doc = await buildPdf(many(120), { lang: 'id', labels, compress: false })
    const n = doc.getNumberOfPages()
    expect(n).toBeGreaterThan(1)
    expect(doc.output()).toContain(`Halaman ${n} dari ${n}`)
  })
  it('tabel tanpa baris tetap menghasilkan PDF dengan kepala kolom', async () => {
    const doc = await buildPdf({ ...base, rows: [] }, { lang: 'id', labels, compress: false })
    expect(doc.getNumberOfPages()).toBe(1)
    expect(doc.output()).toContain('Revenue')
  })
})
