import { t } from '../../../i18n'
import type { ProductRow } from '../../../components/overview/overviewTypes'
import { buildFilename } from '../filename'
import type { ExportTable } from '../types'
import { activeRange, baseMeta, type ExportContext } from './common'

/** Produk teratas Overview sesuai baris yang tampil (urutan revenue dari server). */
export function overviewProductsTable(rows: readonly ProductRow[], c: ExportContext): ExportTable {
  const tr = (k: Parameters<typeof t>[1]) => t(c.lang, k)
  const { from, to } = activeRange(c)
  return {
    title: tr('export.titleProducts'),
    filename: buildFilename('overview-produk', from, to),
    meta: baseMeta(c),
    columns: [
      { key: 'rank', header: tr('export.colRank'), type: 'integer' },
      { key: 'code', header: tr('export.colCode'), type: 'text' },
      { key: 'name', header: tr('productsPage.colProduct'), type: 'text' },
      { key: 'revenue', header: tr('productsPage.colRevenue'), type: 'money' },
      { key: 'units', header: tr('productsPage.colUnits'), type: 'integer' },
      { key: 'share', header: tr('productsPage.colShare'), type: 'percent' },
    ],
    rows: rows.map((r, i) => ({ rank: i + 1, code: r.stockCode, name: r.description, revenue: r.revenue, units: r.units, share: r.sharePct })),
  }
}
