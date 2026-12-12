import type { EChartsCoreOption } from 'echarts/core'
import type { CalibrationBin, CustomerCluster, FeatureWeight, RocPoint, SilhouetteScore } from '../gql/ml'
import { t, type Lang, type MessageKey } from '../i18n'
import type { InsightPalette } from './analyticsChart'

// Grafik bukti model ML di halaman Pelanggan (PLAN 14.5). Semua data adalah agregat dari ops.model_runs; tanpa Customer ID.
// Hanya seri line/bar (komponen yang terdaftar di echartsRegistry).

const pct = (v: number, lang: Lang, d = 0) => `${(v * 100).toFixed(d).replace('.', lang === 'en' ? '.' : ',')}%`
const dec = (v: number, lang: Lang, d = 2) => v.toFixed(d).replace('.', lang === 'en' ? '.' : ',')

function axisStyle(c: InsightPalette) {
  return {
    axisLine: { lineStyle: { color: c.gridLine } },
    axisLabel: { color: c.fgMuted },
    splitLine: { lineStyle: { color: c.gridLine } },
    nameTextStyle: { color: c.fgMuted },
  }
}

const tooltipBase = (c: InsightPalette) => ({
  backgroundColor: c.labelBg,
  borderColor: c.gridLine,
  textStyle: { color: c.fgDefault },
})

/** Kurva ROC data uji + diagonal "menebak acak". Luas di bawah kurva = AUC. */
export function buildRocOption(roc: RocPoint[], auc: number, c: InsightPalette, lang: Lang): EChartsCoreOption {
  const ax = axisStyle(c)
  return {
    animation: false,
    grid: { left: 8, right: 16, top: 28, bottom: 36, containLabel: true },
    legend: { top: 0, textStyle: { color: c.fgMuted } },
    tooltip: {
      ...tooltipBase(c),
      trigger: 'axis',
      valueFormatter: (v: unknown) => (typeof v === 'number' ? pct(v, lang, 1) : String(v ?? '')),
    },
    xAxis: { type: 'value', min: 0, max: 1, name: t(lang, 'customers.ev.roc.x'), nameLocation: 'middle', nameGap: 24, ...ax, axisLabel: { color: c.fgMuted, formatter: (v: number) => pct(v, lang) } },
    yAxis: { type: 'value', min: 0, max: 1, name: t(lang, 'customers.ev.roc.y'), nameLocation: 'middle', nameGap: 40, ...ax, axisLabel: { color: c.fgMuted, formatter: (v: number) => pct(v, lang) } },
    series: [
      {
        id: 'roc',
        name: t(lang, 'customers.ev.roc.model', { auc: dec(auc, lang, 3) }),
        type: 'line',
        data: roc.map((p) => [p.fpr, p.tpr]),
        showSymbol: false,
        lineStyle: { color: c.actual, width: 2.5 },
        itemStyle: { color: c.actual },
        areaStyle: { color: c.actual, opacity: 0.12 },
      },
      {
        id: 'random',
        name: t(lang, 'customers.ev.roc.random'),
        type: 'line',
        data: [[0, 0], [1, 1]],
        showSymbol: false,
        silent: true,
        lineStyle: { color: c.basis, width: 1.5, type: 'dashed' },
        itemStyle: { color: c.basis },
      },
    ],
  }
}

/** Kalibrasi: per bin, rata-rata prediksi (sumbu x) vs porsi churn sesungguhnya (sumbu y). Ideal = diagonal. */
export function buildCalibrationOption(bins: CalibrationBin[], c: InsightPalette, lang: Lang): EChartsCoreOption {
  const ax = axisStyle(c)
  return {
    animation: false,
    grid: { left: 8, right: 16, top: 28, bottom: 36, containLabel: true },
    legend: { top: 0, textStyle: { color: c.fgMuted } },
    tooltip: {
      ...tooltipBase(c),
      trigger: 'item',
      formatter: (p: { seriesId?: string; dataIndex: number }) => {
        if (p.seriesId !== 'model') return ''
        const b = bins[p.dataIndex]
        return t(lang, 'customers.ev.cal.tip', {
          lo: pct(b.lower, lang),
          hi: pct(b.upper, lang),
          pred: pct(b.predicted, lang, 1),
          act: pct(b.actual, lang, 1),
          n: b.count.toLocaleString(lang === 'en' ? 'en-GB' : 'id-ID'),
        })
      },
    },
    xAxis: { type: 'value', min: 0, max: 1, name: t(lang, 'customers.ev.cal.x'), nameLocation: 'middle', nameGap: 24, ...ax, axisLabel: { color: c.fgMuted, formatter: (v: number) => pct(v, lang) } },
    yAxis: { type: 'value', min: 0, max: 1, name: t(lang, 'customers.ev.cal.y'), nameLocation: 'middle', nameGap: 40, ...ax, axisLabel: { color: c.fgMuted, formatter: (v: number) => pct(v, lang) } },
    series: [
      {
        id: 'model',
        name: t(lang, 'customers.ev.cal.model'),
        type: 'line',
        data: bins.map((b) => [b.predicted, b.actual]),
        symbol: 'circle',
        symbolSize: 8,
        lineStyle: { color: c.actual, width: 2 },
        itemStyle: { color: c.actual },
      },
      {
        id: 'ideal',
        name: t(lang, 'customers.ev.cal.ideal'),
        type: 'line',
        data: [[0, 0], [1, 1]],
        showSymbol: false,
        silent: true,
        lineStyle: { color: c.basis, width: 1.5, type: 'dashed' },
        itemStyle: { color: c.basis },
      },
    ],
  }
}

const FEATURE_KEYS = ['recency_days', 'tenure_days', 'orders', 'revenue', 'orders_90d', 'revenue_90d', 'avg_gap_days']
export const featureLabel = (f: string, lang: Lang) =>
  FEATURE_KEYS.includes(f) ? t(lang, `customers.ev.feat.${f}` as MessageKey) : f

/** Bobot regresi logistik per fitur, diurutkan menurut besarnya. Positif (menaikkan churn) dan negatif berwarna beda. */
export function buildWeightsOption(weights: FeatureWeight[], c: InsightPalette, lang: Lang): EChartsCoreOption {
  const ax = axisStyle(c)
  const sorted = [...weights].sort((a, b) => Math.abs(a.weight) - Math.abs(b.weight)) // terbesar di atas (sumbu kategori dari bawah)
  return {
    animation: false,
    grid: { left: 8, right: 24, top: 8, bottom: 28, containLabel: true },
    tooltip: {
      ...tooltipBase(c),
      trigger: 'item',
      formatter: (p: { dataIndex: number }) => {
        const w = sorted[p.dataIndex]
        return `${featureLabel(w.feature, lang)}: ${w.weight > 0 ? '+' : ''}${dec(w.weight, lang)}<br/>${t(lang, w.weight > 0 ? 'customers.ev.w.up' : 'customers.ev.w.down')}`
      },
    },
    xAxis: { type: 'value', name: t(lang, 'customers.ev.w.x'), nameLocation: 'middle', nameGap: 24, ...ax },
    yAxis: { type: 'category', data: sorted.map((w) => featureLabel(w.feature, lang)), ...ax, splitLine: { show: false } },
    series: [
      {
        id: 'weights',
        type: 'bar',
        data: sorted.map((w) => ({ value: w.weight, itemStyle: { color: w.weight > 0 ? c.down : c.up } })),
        barMaxWidth: 18,
        label: { show: true, position: 'right', color: c.fgMuted, formatter: (p: { value: number }) => `${p.value > 0 ? '+' : ''}${dec(p.value, lang)}` },
      },
    ],
  }
}

/** Silhouette per k yang dicoba; k terpilih disorot. */
export function buildSilhouetteOption(byK: SilhouetteScore[], chosenK: number, c: InsightPalette, lang: Lang): EChartsCoreOption {
  const ax = axisStyle(c)
  return {
    animation: false,
    grid: { left: 8, right: 16, top: 24, bottom: 28, containLabel: true },
    tooltip: { ...tooltipBase(c), trigger: 'item', formatter: (p: { name: string; value: number }) => `k = ${p.name}: ${dec(p.value, lang, 3)}` },
    xAxis: { type: 'category', data: byK.map((s) => String(s.k)), name: 'k', nameLocation: 'middle', nameGap: 24, ...ax, splitLine: { show: false } },
    yAxis: { type: 'value', min: 0, name: t(lang, 'customers.ev.sil.y'), nameLocation: 'middle', nameGap: 36, ...ax },
    series: [
      {
        id: 'silhouette',
        type: 'bar',
        barMaxWidth: 48,
        data: byK.map((s) => ({ value: s.silhouette, itemStyle: { color: s.k === chosenK ? c.actual : c.basis, opacity: s.k === chosenK ? 1 : 0.55 } })),
        label: { show: true, position: 'top', color: c.fgMuted, formatter: (p: { value: number }) => dec(p.value, lang, 2) },
      },
    ],
  }
}

/** Porsi pelanggan vs porsi revenue per klaster: memperlihatkan klaster kecil yang membawa sebagian besar revenue. */
export function buildValueSplitOption(
  clusters: CustomerCluster[],
  label: (key: string) => string,
  c: InsightPalette,
  lang: Lang,
): EChartsCoreOption {
  const ax = axisStyle(c)
  const rows = [...clusters].reverse() // urutan revenue turun dari atas
  const fmt = (p: { value: number }) => `${dec(p.value, lang, 1)}%`
  return {
    animation: false,
    grid: { left: 8, right: 40, top: 28, bottom: 24, containLabel: true },
    legend: { top: 0, textStyle: { color: c.fgMuted } },
    tooltip: { ...tooltipBase(c), trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: unknown) => (typeof v === 'number' ? `${dec(v, lang, 1)}%` : '') },
    xAxis: { type: 'value', max: 100, ...ax, axisLabel: { color: c.fgMuted, formatter: (v: number) => `${v}%` } },
    yAxis: { type: 'category', data: rows.map((r) => label(r.label)), ...ax, splitLine: { show: false } },
    series: [
      { id: 'customers', name: t(lang, 'customers.ev.split.customers'), type: 'bar', data: rows.map((r) => r.sharePct), itemStyle: { color: c.basis }, barMaxWidth: 14, label: { show: true, position: 'right', color: c.fgMuted, formatter: fmt } },
      { id: 'revenue', name: t(lang, 'customers.ev.split.revenue'), type: 'bar', data: rows.map((r) => r.revenueSharePct), itemStyle: { color: c.actual }, barMaxWidth: 14, label: { show: true, position: 'right', color: c.fgMuted, formatter: fmt } },
    ],
  }
}
