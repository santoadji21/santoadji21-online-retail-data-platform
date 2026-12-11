import type { ColumnType, ExportTable, ExportValue } from './types'

/** Subset bentuk data write-excel-file yang kita pakai (tipe aslinya terlalu longgar untuk dicek tes). */
export interface XlsxCell {
  value: string | number | null
  type?: StringConstructor | NumberConstructor
  format?: string
  fontWeight?: 'bold'
}
export interface XlsxSheet {
  sheet: string
  data: XlsxCell[][]
  columns: { width: number }[]
  stickyRowsCount?: number
}

const MONEY_FORMAT = '[$£-809]#,##0.00'
const MIN_WIDTH = 8
const MAX_WIDTH = 50

function toCell(value: ExportValue, type: ColumnType): XlsxCell {
  if (value === null || value === undefined || value === '') return { value: null }
  switch (type) {
    case 'money': {
      // NUMERIC(14,2) memuat 15 digit signifikan, jadi aman menjadi double tanpa pembulatan.
      const n = Number(value)
      return Number.isFinite(n) ? { type: Number, value: n, format: MONEY_FORMAT } : { type: String, value: String(value) }
    }
    case 'integer': {
      const n = Number(value)
      return Number.isFinite(n) ? { type: Number, value: n, format: '#,##0' } : { type: String, value: String(value) }
    }
    case 'number': {
      const n = Number(value)
      return Number.isFinite(n) ? { type: Number, value: n } : { type: String, value: String(value) }
    }
    case 'decimal': {
      const n = Number(value)
      return Number.isFinite(n) ? { type: Number, value: n, format: '#,##0.00' } : { type: String, value: String(value) }
    }
    case 'percent': {
      const n = Number(value)
      return Number.isFinite(n) ? { type: Number, value: n / 100, format: '0.0%' } : { type: String, value: String(value) }
    }
    // Tanggal ditulis sebagai teks ISO: serial tanggal Excel bergantung zona waktu, teks ISO tetap terurut benar.
    case 'date':
    case 'text':
    default:
      // Bertipe String, jadi Excel menyimpannya sebagai teks dan tidak pernah menjalankannya sebagai rumus.
      return { type: String, value: String(value) }
  }
}

function widthOf(cells: XlsxCell[]): number {
  const longest = cells.reduce((m, c) => Math.max(m, c.value === null ? 0 : String(c.value).length), 0)
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, longest + 2))
}

/** Dua sheet: Data (kepala tebal, baris pertama beku, angka asli berformat) dan Info (judul dan meta). */
export function buildSheets(table: ExportTable): XlsxSheet[] {
  const header: XlsxCell[] = table.columns.map((c) => ({ type: String, value: c.header, fontWeight: 'bold' }))
  const body: XlsxCell[][] = table.rows.map((r) => table.columns.map((c) => toCell(r[c.key] ?? null, c.type)))
  const widths = table.columns.map((_, i) => ({ width: widthOf([header[i], ...body.map((r) => r[i])]) }))
  const info: XlsxCell[][] = [
    [{ type: String, value: table.title, fontWeight: 'bold' }],
    [{ value: null }],
    ...table.meta.map((m): XlsxCell[] => [
      { type: String, value: m.label, fontWeight: 'bold' },
      { type: String, value: m.value },
    ]),
  ]
  return [
    { sheet: 'Data', data: [header, ...body], columns: widths, stickyRowsCount: 1 },
    { sheet: 'Info', data: info, columns: [{ width: 22 }, { width: 60 }] },
  ]
}

/** Dimuat dinamis supaya pustaka Excel tidak masuk chunk utama. */
export async function xlsxBlob(table: ExportTable): Promise<Blob> {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  return writeExcelFile(buildSheets(table) as never).toBlob()
}
