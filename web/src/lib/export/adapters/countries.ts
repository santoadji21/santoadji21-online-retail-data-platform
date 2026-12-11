import { continentKey } from '../../../components/countries/continent'
import { t } from '../../../i18n'
import type { Derived } from '../../countryInsights'
import { buildFilename } from '../filename'
import type { ExportTable } from '../types'
import { activeRange, baseMeta, type ExportContext } from './common'

const two = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100)

/** Perbandingan negara sesuai baris yang tampil (sudah disaring benua dan diurutkan di layar). */
export function countriesTable(rows: readonly Derived[], c: ExportContext & { continentLabel?: string }): ExportTable {
  const tr = (k: Parameters<typeof t>[1]) => t(c.lang, k)
  const { from, to } = activeRange(c)
  return {
    title: tr('export.titleCountries'),
    filename: buildFilename('negara', from, to),
    meta: baseMeta(c, c.continentLabel ? [{ label: tr('export.metaContinent'), value: c.continentLabel }] : []),
    columns: [
      { key: 'country', header: tr('countries.tb.country'), type: 'text' },
      { key: 'continent', header: tr('countries.tb.continent'), type: 'text' },
      { key: 'revenue', header: tr('countries.tb.revenue'), type: 'money' },
      { key: 'share', header: tr('countries.tb.share'), type: 'percent' },
      { key: 'orders', header: tr('countries.tb.orders'), type: 'integer' },
      { key: 'customers', header: tr('countries.tb.customers'), type: 'integer' },
      { key: 'aov', header: tr('countries.tb.aov'), type: 'money' },
      { key: 'rpc', header: tr('countries.tb.rpc'), type: 'money' },
      { key: 'opc', header: tr('countries.tb.opc'), type: 'decimal' },
      { key: 'yoy', header: tr('countries.tb.yoy'), type: 'percent' },
      { key: 'thin', header: tr('export.colThin'), type: 'text' },
    ],
    rows: rows.map((r) => ({
      country: r.country,
      continent: t(c.lang, continentKey(r.continent)),
      revenue: r.revenue,
      share: r.sharePct,
      orders: r.orders,
      customers: r.customers,
      aov: r.aov === null ? null : (Math.round(r.aov * 100) / 100).toFixed(2),
      rpc: r.revPerCustomer === null ? null : (Math.round(r.revPerCustomer * 100) / 100).toFixed(2),
      opc: two(r.ordersPerCustomer),
      yoy: r.yoyPct,
      thin: r.thin ? tr('export.yes') : '',
    })),
  }
}
