import type { CountryRetention } from '../../../gql/customers'
import { t } from '../../../i18n'
import { isThin, type PeriodRow } from '../../customers'
import { buildFilename } from '../filename'
import type { ExportTable } from '../types'
import { activeRange, baseMeta, type ExportContext } from './common'

/** Pelanggan baru dan returning per periode, sesuai baris yang tampil. `label` memberi teks periode menurut bahasa UI. */
export function acquisitionTable(
  rows: readonly PeriodRow[],
  c: ExportContext & { grain: 'MONTH' | 'QUARTER'; label: (periodStart: string) => string },
): ExportTable {
  const tr = (k: Parameters<typeof t>[1]) => t(c.lang, k)
  const { from, to } = activeRange(c)
  return {
    title: tr('export.titleAcquisition'),
    filename: buildFilename(`pelanggan-${c.grain === 'MONTH' ? 'bulan' : 'kuartal'}`, from, to),
    meta: baseMeta(c, [{ label: tr('export.metaGrain'), value: tr(c.grain === 'MONTH' ? 'export.grainMonth' : 'export.grainQuarter') }]),
    columns: [
      { key: 'start', header: tr('export.colPeriodStart'), type: 'date' },
      { key: 'period', header: tr('export.colPeriod'), type: 'text' },
      { key: 'new', header: tr('export.colNew'), type: 'integer' },
      { key: 'returning', header: tr('export.colReturning'), type: 'integer' },
      { key: 'active', header: tr('export.colActive'), type: 'integer' },
      { key: 'partial', header: tr('export.colPartial'), type: 'text' },
    ],
    rows: rows.map((r) => ({
      start: r.periodStart,
      period: c.label(r.periodStart),
      new: r.newCustomers,
      returning: r.returningCustomers,
      active: r.newCustomers + r.returningCustomers,
      partial: r.partial ? tr('export.yes') : '',
    })),
  }
}

/** Retensi per negara sesuai urutan di layar. Dihitung atas seluruh data, jadi filter tidak dipakai dan itu dicatat di meta. */
export function retentionTable(rows: readonly CountryRetention[], c: Pick<ExportContext, 'lang' | 'dataFrom' | 'dataTo' | 'now'>): ExportTable {
  const tr = (k: Parameters<typeof t>[1]) => t(c.lang, k)
  const ctx: ExportContext = { lang: c.lang, dataFrom: c.dataFrom, dataTo: c.dataTo, now: c.now }
  return {
    title: tr('export.titleRetention'),
    filename: buildFilename('retensi-negara', ctx.dataFrom ?? undefined, ctx.dataTo ?? undefined),
    meta: baseMeta(ctx, [{ label: tr('export.metaPartial'), value: tr('export.retentionStatic') }]),
    columns: [
      { key: 'country', header: tr('customers.ret.col.country'), type: 'text' },
      { key: 'customers', header: tr('customers.ret.col.customers'), type: 'integer' },
      { key: 'repeat', header: tr('customers.ret.col.repeat'), type: 'integer' },
      { key: 'rate', header: tr('customers.ret.col.rate'), type: 'percent' },
      { key: 'opc', header: tr('customers.ret.col.opc'), type: 'decimal' },
      { key: 'thin', header: tr('export.colThin'), type: 'text' },
    ],
    rows: rows.map((r) => ({
      country: r.country,
      customers: r.customers,
      repeat: r.repeatCustomers,
      rate: r.repeatRatePct,
      opc: Math.round(r.ordersPerCustomer * 100) / 100,
      thin: isThin(r) ? tr('export.yes') : '',
    })),
  }
}
