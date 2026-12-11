/** Bentuk data bersama untuk ekspor: tiap halaman membuat satu ExportTable, ketiga format (CSV, Excel, PDF) membacanya. */
export type ColumnType = 'text' | 'integer' | 'decimal' | 'number' | 'money' | 'percent' | 'date'

export interface ExportColumn {
  key: string
  header: string
  /**
   * text: teks apa adanya; integer: bilangan bulat; decimal: angka dengan dua desimal (rasio, rata-rata); number: angka umum tanpa format tetap (hitungan atau uang bercampur); money: string desimal dari API (mis. "1234.50");
   * percent: angka dalam satuan persen (12.3 berarti 12,3%); date: string ISO YYYY-MM-DD.
   */
  type: ColumnType
}

export type ExportValue = string | number | null

export interface ExportMeta {
  label: string
  value: string
}

export interface ExportTable {
  /** Judul tabel, mengikuti bahasa UI. */
  title: string
  /** Dasar nama berkas tanpa ekstensi, mis. "retail-produk-2011-01-01_2011-11-30". */
  filename: string
  /** Filter, periode, mata uang, dan catatan yang ikut di sheet Info (Excel) dan kepala halaman (PDF). Tidak masuk CSV. */
  meta: ExportMeta[]
  columns: ExportColumn[]
  rows: Record<string, ExportValue>[]
}
