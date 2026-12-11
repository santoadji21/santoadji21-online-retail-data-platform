import type { Lang } from '../../i18n'
import type { ExportMeta } from './types'

export interface SnapshotPdfOptions {
  title: string
  meta: ExportMeta[]
  lang: Lang
  labels: { page: (n: number, total: number) => string }
  /** Skala piksel tangkapan (bawaan 2). */
  scale?: number
  /** Matikan kompresi (hanya untuk tes). */
  compress?: boolean
}

const MARGIN = 36
const FOOTER = 24

/** Potong kanvas sumber menjadi irisan vertikal setinggi `sh` piksel mulai dari `sy`, kembalikan PNG data URL. */
function sliceToDataUrl(src: HTMLCanvasElement, sy: number, sh: number): string {
  const part = document.createElement('canvas')
  part.width = src.width
  part.height = sh
  const ctx = part.getContext('2d')
  if (!ctx) throw new Error('canvas 2d context unavailable')
  ctx.drawImage(src, 0, sy, src.width, sh, 0, 0, src.width, sh)
  return part.toDataURL('image/png')
}

/**
 * Tangkap `element` seperti tampil di layar (grafik canvas ikut, warna dari tema aktif) lalu susun menjadi PDF A4 potret.
 * Hasilnya gambar: teks tidak bisa diseleksi. snapdom dan jsPDF dimuat dinamis, tidak masuk chunk utama.
 */
export async function snapshotPdfBlob(element: HTMLElement, opts: SnapshotPdfOptions): Promise<Blob> {
  const [{ snapdom }, { jsPDF }] = await Promise.all([import('@zumer/snapdom'), import('jspdf')])
  const result = await snapdom(element, { scale: opts.scale ?? 2 })
  const canvas = await result.toCanvas()
  if (!canvas.width || !canvas.height) throw new Error('empty capture')

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4', compress: opts.compress ?? true })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const contentW = pageW - MARGIN * 2
  const bottom = pageH - MARGIN - FOOTER

  doc.setFont('helvetica', 'bold').setFontSize(15).text(opts.title, MARGIN, MARGIN + 6)
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(90)
  let y = MARGIN + 24
  for (const m of opts.meta) {
    doc.text(`${m.label}: ${m.value}`, MARGIN, y, { maxWidth: contentW })
    y += 12
  }
  doc.setTextColor(0)
  y += 6

  const ptPerPx = contentW / canvas.width
  let sy = 0
  let top = y
  while (sy < canvas.height) {
    const availPt = bottom - top
    const slicePx = Math.min(canvas.height - sy, Math.max(1, Math.floor(availPt / ptPerPx)))
    const url = sliceToDataUrl(canvas, sy, slicePx)
    doc.addImage(url, 'PNG', MARGIN, top, contentW, slicePx * ptPerPx, undefined, 'FAST')
    sy += slicePx
    if (sy < canvas.height) {
      doc.addPage()
      top = MARGIN
    }
  }

  const total = doc.getNumberOfPages()
  doc.setFontSize(8).setTextColor(110)
  for (let n = 1; n <= total; n++) {
    doc.setPage(n)
    doc.text(opts.title, MARGIN, pageH - 20)
    doc.text(opts.labels.page(n, total), pageW - MARGIN, pageH - 20, { align: 'right' })
  }
  return doc.output('blob')
}
