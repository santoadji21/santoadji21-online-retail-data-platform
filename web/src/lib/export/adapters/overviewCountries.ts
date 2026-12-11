import { t } from '../../../i18n'
import type { CountryRow } from '../../../components/overview/overviewTypes'
import { buildFilename } from '../filename'
import type { ExportTable } from '../types'
import { activeRange, baseMeta, type ExportContext } from './common'

/** Revenue per negara Overview sesuai baris yang tampil (urutan API). */
export function overviewCountriesTable(rows: readonly CountryRow[], c: ExportContext): ExportTable {
  const tr = (k: Parameters<typeof t>[1]) => t(c.lang, k)
  const { from, to } = activeRange(c)
  return {
    title: tr('export.titleOverviewCountries'),
    filename: buildFilename('overview-negara', from, to),
    meta: baseMeta(c),
    columns: [
      { key: 'country', header: tr('countries.tb.country'), type: 'text' },
      { key: 'revenue', header: tr('countries.tb.revenue'), type: 'money' },
      { key: 'share', header: tr('countries.tb.share'), type: 'percent' },
      { key: 'orders', header: tr('countries.tb.orders'), type: 'integer' },
      { key: 'customers', header: tr('countries.tb.customers'), type: 'integer' },
      { key: 'yoy', header: tr('countries.tb.yoy'), type: 'percent' },
    ],
    rows: rows.map((r) => ({ country: r.country, revenue: r.revenue, share: r.sharePct, orders: r.orders, customers: r.customers, yoy: r.yoyPct })),
  }
}
