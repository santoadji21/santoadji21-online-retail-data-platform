import { t } from '../../../i18n'
import { buildFilename } from '../filename'
import type { ExportTable } from '../types'
import { activeRange, baseMeta, type ExportContext } from './common'

/** Baris yang dibutuhkan; sengaja tidak menerima field lain supaya tidak ada data tak terduga ikut diekspor. */
export interface ProductExportRow {
  stockCode: string
  description: string
  units: number
  revenue: string
  sharePct: number
  orders: number
  customers: number
  bulkDriven: boolean
}

/** Tabel produk teratas sesuai urutan di layar (urutan dari server). */
export function productsTable(rows: readonly ProductExportRow[], c: ExportContext & { sortLabel: string }): ExportTable {
  const tr = (k: Parameters<typeof t>[1]) => t(c.lang, k)
  const { from, to } = activeRange(c)
  return {
    title: tr('export.titleProducts'),
    filename: buildFilename('produk', from, to),
    meta: baseMeta(c, [{ label: tr('export.metaSort'), value: c.sortLabel }]),
    columns: [
      { key: 'rank', header: tr('export.colRank'), type: 'integer' },
      { key: 'code', header: tr('export.colCode'), type: 'text' },
      { key: 'name', header: tr('productsPage.colProduct'), type: 'text' },
      { key: 'revenue', header: tr('productsPage.colRevenue'), type: 'money' },
      { key: 'units', header: tr('productsPage.colUnits'), type: 'integer' },
      { key: 'orders', header: tr('productsPage.colOrders'), type: 'integer' },
      { key: 'customers', header: tr('productsPage.colCustomers'), type: 'integer' },
      { key: 'share', header: tr('productsPage.colShare'), type: 'percent' },
      { key: 'bulk', header: tr('export.colBulk'), type: 'text' },
    ],
    rows: rows.map((r, i) => ({
      rank: i + 1,
      code: r.stockCode,
      name: r.description,
      revenue: r.revenue,
      units: r.units,
      orders: r.orders,
      customers: r.customers,
      share: r.sharePct,
      bulk: r.bulkDriven ? tr('export.bulkYes') : '',
    })),
  }
}
