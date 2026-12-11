// @vitest-environment node
import { unzipSync, strFromU8 } from 'fflate'
import writeExcelFile from 'write-excel-file/node'
import { describe, expect, it } from 'vitest'
import { buildSheets } from './xlsx'
import type { ExportTable } from './types'

const table: ExportTable = {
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
    { key: 'last', header: 'Terakhir', type: 'date' },
  ],
  rows: [
    { name: '=HYPERLINK("x")', rev: '17068582.72', orders: 1234, share: 12.5, last: '2011-12-09' },
    { name: 'Mug', rev: null, orders: null, share: null, last: null },
  ],
}

describe('buildSheets', () => {
  const [data, info] = buildSheets(table)

  it('dua sheet: Data dan Info', () => {
    expect(data.sheet).toBe('Data')
    expect(info.sheet).toBe('Info')
  })
  it('kepala kolom tebal dan baris pertama dibekukan', () => {
    expect(data.data[0].map((c) => c.value)).toEqual(['Nama', 'Revenue', 'Pesanan', 'Porsi', 'Terakhir'])
    expect(data.data[0].every((c) => c.fontWeight === 'bold')).toBe(true)
    expect(data.stickyRowsCount).toBe(1)
  })
  it('uang menjadi angka dengan format pound; tanpa pembulatan pada revenue penuh', () => {
    const c = data.data[1][1]
    expect(c.type).toBe(Number)
    expect(c.value).toBe(17068582.72)
    expect(c.format).toContain('£')
    expect(c.format).toContain('#,##0.00')
  })
  it('bilangan bulat berformat ribuan, persen dibagi 100 dengan format 0.0%', () => {
    expect(data.data[1][2]).toMatchObject({ type: Number, value: 1234, format: '#,##0' })
    expect(data.data[1][3]).toMatchObject({ type: Number, value: 0.125, format: '0.0%' })
  })
  it('tanggal ditulis sebagai teks ISO (bebas zona waktu)', () => {
    expect(data.data[1][4]).toMatchObject({ type: String, value: '2011-12-09' })
  })
  it('teks yang diawali = tetap teks, bukan rumus', () => {
    expect(data.data[1][0]).toMatchObject({ type: String, value: '=HYPERLINK("x")' })
  })
  it('nilai null menjadi sel kosong', () => {
    expect(data.data[2][1].value).toBeNull()
    expect(data.data[2][2].value).toBeNull()
  })
  it('lebar kolom mengikuti isi, dibatasi 8 sampai 50 karakter', () => {
    expect(data.columns).toHaveLength(5)
    for (const c of data.columns) expect(c.width).toBeGreaterThanOrEqual(8)
    for (const c of data.columns) expect(c.width).toBeLessThanOrEqual(50)
    expect(data.columns[0].width).toBeGreaterThan(data.columns[3].width - 1)
  })
  it('sheet Info memuat judul lalu pasangan label dan nilai dari meta', () => {
    const flat = info.data.map((r) => r.map((c) => c.value))
    expect(flat[0]).toEqual(['Produk teratas'])
    expect(flat).toContainEqual(['Mata uang', 'GBP'])
    expect(flat).toContainEqual(['Periode', '2011-01-01 sampai 2011-11-30'])
  })
})

describe('tipe decimal dan number', () => {
  const t2: ExportTable = {
    title: 'T',
    filename: 'f',
    meta: [],
    columns: [
      { key: 'd', header: 'D', type: 'decimal' },
      { key: 'n', header: 'N', type: 'number' },
    ],
    rows: [{ d: 6.6, n: '17068582.72' }, { d: null, n: 'abc' }],
  }
  const [sheet] = buildSheets(t2)
  it('decimal berformat dua desimal; number angka umum tanpa format', () => {
    expect(sheet.data[1][0]).toMatchObject({ type: Number, value: 6.6, format: '#,##0.00' })
    expect(sheet.data[1][1]).toMatchObject({ type: Number, value: 17068582.72 })
    expect(sheet.data[1][1].format).toBeUndefined()
  })
  it('nilai yang bukan angka jatuh ke teks, null ke sel kosong', () => {
    expect(sheet.data[2][1]).toMatchObject({ type: String, value: 'abc' })
    expect(sheet.data[2][0].value).toBeNull()
  })
})

describe('berkas xlsx hasil penulis', () => {
  it('berupa zip valid dengan dua sheet dan angka asli di sheet Data', async () => {
    const buf = await writeExcelFile(buildSheets(table) as never).toBuffer()
    const files = unzipSync(new Uint8Array(buf))
    expect(Object.keys(files)).toContain('xl/worksheets/sheet1.xml')
    expect(Object.keys(files)).toContain('xl/worksheets/sheet2.xml')
    const sheet1 = strFromU8(files['xl/worksheets/sheet1.xml'])
    expect(sheet1).toContain('17068582.72')
    expect(sheet1).toContain('0.125')
    expect(sheet1).not.toMatch(/<f>/) // tidak ada rumus
    const wb = strFromU8(files['xl/workbook.xml'])
    expect(wb).toContain('name="Data"')
    expect(wb).toContain('name="Info"')
  })
})
