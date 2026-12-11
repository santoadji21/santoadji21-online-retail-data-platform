import type { Lang } from '../../i18n'
import type { ColumnType, ExportTable, ExportValue } from './types'

export interface PdfLabels {
  /** Teks nomor halaman di kaki, mis. "Halaman 2 dari 5". */
  page: (n: number, total: number) => string
}
export interface PdfOptions {
  lang: Lang
  labels: PdfLabels
  /** Matikan kompresi (hanya untuk tes yang membaca teks mentah PDF). */
  compress?: boolean
}

const WIDE_COLUMNS = 6
const MARGIN = 36

const locale = (lang: Lang) => (lang === 'id' ? 'id-ID' : 'en-GB')

/** Format sel untuk dibaca manusia di PDF, mengikuti bahasa UI. Nilai Excel dan CSV tidak lewat sini. */
export function formatCell(value: ExportValue, type: ColumnType, lang: Lang): string {
  if (value === null || value === undefined || value === '') return ''
  const loc = locale(lang)
  switch (type) {
    case 'money':
      return '£' + new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value))
    case 'integer':
      return new Intl.NumberFormat(loc, { maximumFractionDigits: 0 }).format(Number(value))
    case 'number':
      return new Intl.NumberFormat(loc, { maximumFractionDigits: 6 }).format(Number(value))
    case 'decimal':
      return new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value))
    case 'percent':
      return new Intl.NumberFormat(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Number(value)) + '%'
    default:
      return String(value)
  }
}

/** Dimuat dinamis: pustaka PDF tidak masuk chunk utama. */
export async function buildPdf(table: ExportTable, opts: PdfOptions) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const landscape = table.columns.length > WIDE_COLUMNS
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'pt', format: 'a4', compress: opts.compress ?? true })
  const pageW = doc.internal.pageSize.getWidth()

  doc.setFont('helvetica', 'bold').setFontSize(15).text(table.title, MARGIN, MARGIN + 6)
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(90)
  let y = MARGIN + 24
  for (const m of table.meta) {
    doc.text(`${m.label}: ${m.value}`, MARGIN, y, { maxWidth: pageW - MARGIN * 2 })
    y += 12
  }
  doc.setTextColor(0)

  const numeric = new Set<ColumnType>(['integer', 'decimal', 'number', 'money', 'percent'])
  autoTable(doc, {
    startY: y + 6,
    margin: { left: MARGIN, right: MARGIN, bottom: MARGIN + 10 },
    head: [table.columns.map((c) => c.header)],
    body: table.rows.map((r) => table.columns.map((c) => formatCell(r[c.key] ?? null, c.type, opts.lang))),
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: [31, 95, 224], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 247, 250] },
    columnStyles: Object.fromEntries(
      table.columns.map((c, i) => [i, numeric.has(c.type) ? { halign: 'right' as const } : {}]),
    ),
  })

  const total = doc.getNumberOfPages()
  const pageH = doc.internal.pageSize.getHeight()
  doc.setFontSize(8).setTextColor(110)
  for (let n = 1; n <= total; n++) {
    doc.setPage(n)
    doc.text(table.title, MARGIN, pageH - 20)
    doc.text(opts.labels.page(n, total), pageW - MARGIN, pageH - 20, { align: 'right' })
  }
  return doc
}

export async function pdfBlob(table: ExportTable, opts: PdfOptions): Promise<Blob> {
  return (await buildPdf(table, opts)).output('blob')
}
