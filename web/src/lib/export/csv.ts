import type { ExportTable, ExportValue } from './types'

const BOM = '﻿'
const EOL = '\r\n'
// Excel menjalankan sel teks yang diawali karakter ini sebagai rumus (CSV injection).
const FORMULA_START = /^[=+\-@\t\r]/

function cell(value: ExportValue, type: string): string {
  if (value === null || value === undefined) return ''
  // Persen dan rasio dibulatkan dua desimal supaya CSV terbaca (Excel menyimpan nilai penuh berformat); uang dan hitungan apa adanya.
  let s = (type === 'percent' || type === 'decimal') && typeof value === 'number' ? String(Math.round(value * 100) / 100) : String(value)
  // Penjaga rumus hanya untuk kolom teks; kolom angka (uang negatif, dll.) tetap apa adanya.
  if (type === 'text' && FORMULA_START.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CSV RFC 4180: UTF-8 dengan BOM (agar Excel membaca karakter benar), pemisah koma, akhir baris CRLF. Hanya tabel; meta tidak ikut. */
export function toCsv(table: ExportTable): string {
  const head = table.columns.map((c) => cell(c.header, 'header')).join(',')
  const body = table.rows.map((r) => table.columns.map((c) => cell(r[c.key] ?? null, c.type)).join(','))
  return BOM + [head, ...body].map((l) => l + EOL).join('')
}

export function csvBlob(table: ExportTable): Blob {
  return new Blob([toCsv(table)], { type: 'text/csv;charset=utf-8' })
}
