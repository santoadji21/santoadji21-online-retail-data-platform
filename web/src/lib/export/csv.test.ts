import { describe, expect, it } from 'vitest'
import { toCsv } from './csv'
import type { ExportTable } from './types'

const table = (rows: ExportTable['rows'], columns?: ExportTable['columns']): ExportTable => ({
  title: 'T',
  filename: 'f',
  meta: [{ label: 'Mata uang', value: 'GBP' }],
  columns: columns ?? [
    { key: 'a', header: 'Nama', type: 'text' },
    { key: 'b', header: 'Revenue', type: 'money' },
    { key: 'c', header: 'Pesanan', type: 'integer' },
  ],
  rows,
})

describe('toCsv', () => {
  it('diawali BOM UTF-8, kepala kolom, lalu baris; akhir baris CRLF', () => {
    const out = toCsv(table([{ a: 'Mug', b: '12.50', c: 3 }]))
    expect(out).toBe('﻿Nama,Revenue,Pesanan\r\nMug,12.50,3\r\n')
  })
  it('meta tidak ikut ke CSV', () => {
    expect(toCsv(table([]))).not.toContain('GBP')
  })
  it('mengutip sel yang memuat koma, tanda kutip, atau baris baru; tanda kutip digandakan', () => {
    const out = toCsv(table([{ a: 'Mug, "besar"\nbiru', b: '1.00', c: 1 }]))
    expect(out).toContain('"Mug, ""besar""\nbiru",1.00,1')
  })
  it('null menjadi sel kosong', () => {
    expect(toCsv(table([{ a: 'X', b: null, c: null }]))).toContain('\r\nX,,\r\n')
  })
  it('kepala kolom juga dikutip bila perlu', () => {
    const out = toCsv(table([], [{ key: 'a', header: 'Revenue, GBP', type: 'text' }]))
    expect(out).toBe('﻿"Revenue, GBP"\r\n')
  })
  it('sel teks yang diawali = + - @ diberi awalan apostrof (penjaga rumus)', () => {
    const out = toCsv(table([
      { a: '=SUM(A1:A9)', b: '1.00', c: 1 },
      { a: '+1', b: '1.00', c: 1 },
      { a: '-2', b: '1.00', c: 1 },
      { a: '@cmd', b: '1.00', c: 1 },
    ]))
    expect(out).toContain("'=SUM(A1:A9),1.00")
    expect(out).toContain("'+1,1.00")
    expect(out).toContain("'-2,1.00")
    expect(out).toContain("'@cmd,1.00")
  })
  it('kolom angka tidak diberi awalan: uang negatif tetap angka', () => {
    expect(toCsv(table([{ a: 'Retur', b: '-5.00', c: -1 }]))).toContain('Retur,-5.00,-1')
  })
  it('persen dan rasio dibulatkan dua desimal di CSV', () => {
    const cols: ExportTable['columns'] = [{ key: 'p', header: 'Persen', type: 'percent' }, { key: 'd', header: 'Rasio', type: 'decimal' }]
    expect(toCsv(table([{ p: 1.6267094612059272, d: 6.666666 }], cols))).toBe('\uFEFFPersen,Rasio\r\n1.63,6.67\r\n')
  })
  it('angka ditulis mentah dengan titik desimal (tidak mengikuti bahasa UI)', () => {
    const cols: ExportTable['columns'] = [{ key: 'p', header: 'Persen', type: 'percent' }]
    expect(toCsv(table([{ p: 12.3 }], cols))).toBe('﻿Persen\r\n12.3\r\n')
  })
})
