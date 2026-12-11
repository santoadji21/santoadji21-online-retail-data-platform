import { t } from '../../../i18n'
import type { TrendPointData } from '../../chart'
import type { Grain } from '../../url'
import { buildFilename } from '../filename'
import type { ExportColumn, ExportTable } from '../types'
import { activeRange, baseMeta, type ExportContext } from './common'

/** Revenue per periode (bulan, kuartal, tahun, atau minggu retail) sesuai grafik dan tabel tren di layar. */
export function trendTable(points: readonly TrendPointData[], c: ExportContext & { grain: Grain; compareLastYear: boolean }): ExportTable {
  const tr = (k: Parameters<typeof t>[1]) => t(c.lang, k)
  const noun = t(c.lang, `trend.noun.${c.grain}` as Parameters<typeof t>[1])
  const { from, to } = activeRange(c)
  const columns: ExportColumn[] = [
    { key: 'period', header: tr('trend.colPeriod'), type: 'text' },
    { key: 'revenue', header: tr('export.colRevenue'), type: 'money' },
    { key: 'orders', header: tr('export.colOrders'), type: 'integer' },
    { key: 'customers', header: tr('export.colCustomersN'), type: 'integer' },
    { key: 'partial', header: tr('trend.partial'), type: 'text' },
    ...(c.compareLastYear
      ? ([
          { key: 'lastYear', header: tr('export.colLastYear'), type: 'money' },
          { key: 'yoy', header: tr('export.colYoy'), type: 'percent' },
        ] as ExportColumn[])
      : []),
  ]
  return {
    title: t(c.lang, 'export.titleTrend', { noun }),
    filename: buildFilename(`revenue-${c.grain.toLowerCase().replace('_', '-')}`, from, to),
    meta: baseMeta(c, [{ label: tr('export.metaGrainTrend'), value: noun }]),
    columns,
    rows: points.map((p) => ({
      period: p.period,
      revenue: p.revenue,
      orders: p.orders,
      customers: p.customers,
      partial: p.isPartial ? tr('export.yes') : '',
      ...(c.compareLastYear ? { lastYear: p.lastYearRevenue, yoy: p.yoyPct } : {}),
    })),
  }
}
