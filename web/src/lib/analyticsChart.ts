import type { EChartsCoreOption } from 'echarts/core'
import type { GrowthBridge, YearForecast } from '../gql/analytics'
import { t, type Lang, type MessageKey } from '../i18n'
import { formatCompactDecimal, formatDecimal } from './format'

/** Warna aktual (string) untuk kanvas, dibaca dari token semantik oleh useChartColors. */
export interface InsightPalette {
  basis: string
  actual: string
  projected: string
  band: string
  up: string
  down: string
  total: string
  fgMuted: string
  fgDefault: string
  gridLine: string
  labelBg: string
}

export const INSIGHT_COLOR_TOKENS = {
  basis: 'fg.muted',
  actual: 'bar.to',
  projected: 'accent.solid',
  band: 'accent.solid',
  up: 'delta.up.fg',
  down: 'delta.down.fg',
  total: 'bar.to',
  fgMuted: 'fg.muted',
  fgDefault: 'fg.default',
  gridLine: 'grid.line',
  labelBg: 'bg.panel',
} as const satisfies Record<keyof InsightPalette, string>

export function insightPaletteFromColors(colors: Record<string, string>): InsightPalette {
  const out = {} as Record<string, string>
  for (const [key, token] of Object.entries(INSIGHT_COLOR_TOKENS)) out[key] = colors[token]
  return out as unknown as InsightPalette
}

const num = (v: string | null | undefined): number | null => (v == null ? null : Number(v))

function axisLabel(v: number, lang: Lang): string {
  if (!Number.isFinite(v)) return ''
  const dec = lang === 'en' ? '.' : ','
  const unit = (n: number, d: number, s: string) => `${String(Math.round((n / d) * 10) / 10).replace('.', dec)}${s}`
  if (Math.abs(v) >= 1e6) return unit(v, 1e6, 'M')
  if (Math.abs(v) >= 1e3) return unit(v, 1e3, 'K')
  return String(v)
}

export interface ForecastOptions {
  /** Revenue minggu tahun basis (string Decimal) per retailWeek; opsional. */
  basis?: ReadonlyMap<number, string>
  palette: InsightPalette
  lang: Lang
}

const gbp = (v: string | null | undefined, lang: Lang) => (v == null ? '–' : formatDecimal(v, { prefix: '£', decimals: 0, lang }))

/**
 * Garis mingguan: basis (abu), aktual, proyeksi putus-putus, pita low-high.
 * Pita = dua garis bertumpuk (low tanpa isian, selisih berisian). ECharts hanya menerima angka untuk posisi:
 * Number() dipakai HANYA untuk plotting; teks tooltip memakai string asli.
 */
export function buildForecastOption(points: YearForecast['points'], opts: ForecastOptions): EChartsCoreOption {
  const { palette: c, lang } = opts
  const weeks = points.map((p) => p.retailWeek)
  const actual = points.map((p) => num(p.actual))
  const projected = points.map((p) => num(p.projected))
  // Sambungkan proyeksi ke titik aktual terakhir agar garis tidak terputus secara visual.
  const lastActual = actual.reduce<number>((acc, v, i) => (v !== null ? i : acc), -1)
  const projPlot = projected.slice()
  if (lastActual >= 0 && projPlot[lastActual] === null && projPlot.slice(lastActual + 1).some((v) => v !== null)) projPlot[lastActual] = actual[lastActual]
  // Pita hanya untuk minggu tanpa aktual: pada minggu parsial pita API tidak dijepit dan bisa berada di bawah aktual.
  const showBand = (p: YearForecast['points'][number]) => p.actual == null && p.low != null && p.high != null
  const low = points.map((p) => (showBand(p) ? Number(p.low) : null))
  const band = points.map((p) => (showBand(p) ? Number(p.high) - Number(p.low) : null))
  const basis = points.map((p) => num(opts.basis?.get(p.retailWeek)))
  const max = Math.max(0, ...points.flatMap((p) => [num(p.actual), num(p.high), num(p.projected), num(opts.basis?.get(p.retailWeek))]).filter((v): v is number => v !== null))

  const series: Record<string, unknown>[] = []
  if (basis.some((v) => v !== null)) {
    series.push({ id: 'basis', name: t(lang, 'analytics.fc.basis'), type: 'line', data: basis, showSymbol: false, smooth: false, lineStyle: { color: c.basis, width: 1.5, opacity: 0.7 }, itemStyle: { color: c.basis } })
  }
  series.push(
    { id: 'band-low', name: 'band-low', type: 'line', stack: 'band', data: low, showSymbol: false, silent: true, lineStyle: { opacity: 0 }, tooltip: { show: false } },
    { id: 'band', name: t(lang, 'analytics.fc.band'), type: 'line', stack: 'band', data: band, showSymbol: false, silent: true, lineStyle: { opacity: 0 }, areaStyle: { color: c.band, opacity: 0.16 }, itemStyle: { color: c.band } },
    { id: 'actual', name: t(lang, 'analytics.fc.actual'), type: 'line', data: actual, showSymbol: false, lineStyle: { color: c.actual, width: 2.5 }, itemStyle: { color: c.actual } },
    { id: 'projected', name: t(lang, 'analytics.fc.projected'), type: 'line', data: projPlot, showSymbol: false, lineStyle: { color: c.projected, width: 2, type: 'dashed' }, itemStyle: { color: c.projected } },
  )

  return {
    animation: false,
    grid: { left: 8, right: 16, top: 16, bottom: 28, containLabel: true },
    legend: { show: false },
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: c.labelBg,
      borderColor: c.gridLine,
      textStyle: { color: c.fgDefault, fontSize: 12 },
      formatter: (raw: unknown) => {
        const list = raw as { dataIndex: number }[]
        const i = list[0]?.dataIndex
        const p = points[i]
        if (!p) return ''
        const rows: [string, string][] = []
        const b = opts.basis?.get(p.retailWeek)
        if (b != null) rows.push([t(lang, 'analytics.fc.basis'), gbp(b, lang)])
        if (p.actual != null) rows.push([t(lang, 'analytics.fc.actual'), gbp(p.actual, lang)])
        if (p.projected != null) rows.push([t(lang, 'analytics.fc.projected'), gbp(p.projected, lang)])
        if (p.low != null && p.high != null) rows.push([t(lang, 'analytics.fc.band'), `${gbp(p.low, lang)} – ${gbp(p.high, lang)}`])
        return `<b>${t(lang, 'analytics.fc.week', { n: p.retailWeek })}</b> (${p.weekStart})<br/>${rows.map(([k, v]) => `${k}: ${v}`).join('<br/>')}`
      },
    },
    xAxis: {
      type: 'category',
      data: weeks,
      boundaryGap: false,
      axisLine: { lineStyle: { color: c.gridLine } },
      axisLabel: { color: c.fgMuted, interval: 'auto' },
      name: t(lang, 'analytics.fc.axisWeek'),
      nameLocation: 'middle',
      nameGap: 26,
      nameTextStyle: { color: c.fgMuted },
    },
    yAxis: {
      type: 'value',
      max: max > 0 ? undefined : 1,
      axisLabel: { color: c.fgMuted, formatter: (v: number) => axisLabel(v, lang) },
      splitLine: { lineStyle: { color: c.gridLine, type: 'dashed' } },
    },
    series,
  }
}

export const BRIDGE_EFFECT_KEYS: Record<string, MessageKey> = {
  customers: 'analytics.br.customers',
  frequency: 'analytics.br.frequency',
  unitsPerOrder: 'analytics.br.unitsPerOrder',
  pricePerUnit: 'analytics.br.pricePerUnit',
}

export function bridgeEffectLabel(lang: Lang, key: string): string {
  const k = BRIDGE_EFFECT_KEYS[key]
  return k ? t(lang, k) : key
}

/** Persen bertanda satu desimal menurut bahasa: +12,3% / -4.5%. */
export function signedPct(v: number, lang: Lang): string {
  const s = Math.abs(v).toFixed(1).replace('.', lang === 'id' ? ',' : '.')
  return `${v < 0 && Number(s.replace(',', '.')) !== 0 ? '-' : v > 0 ? '+' : ''}${s}%`
}

/** Jumlah bertanda ringkas: +£12K / -£3K. */
export function signedMoney(v: string, lang: Lang): string {
  const neg = v.trim().startsWith('-')
  const body = formatCompactDecimal(neg ? v.trim().slice(1) : v.trim(), { prefix: '£', lang })
  return `${neg ? '-' : '+'}${body}`
}

/**
 * Waterfall (batang bertumpuk): basis transparan + batang naik + batang turun + batang total.
 * Posisi memakai Number (hanya plotting); label teks memakai string asli.
 */
export function buildBridgeOption(bridge: GrowthBridge, opts: { palette: InsightPalette; lang: Lang; narrow?: boolean }): EChartsCoreOption {
  const { palette: c, lang } = opts
  const from = Number(bridge.revenueFrom)
  const to = Number(bridge.revenueTo)
  const cats = [
    t(lang, 'analytics.br.from', { year: bridge.yearFrom }),
    ...bridge.effects.map((e) => bridgeEffectLabel(lang, e.key)),
    t(lang, 'analytics.br.to', { year: bridge.yearTo }),
  ]
  const base: (number | null)[] = [0]
  const up: (number | null)[] = [null]
  const down: (number | null)[] = [null]
  const total: (number | null)[] = [from]
  let run = from
  for (const e of bridge.effects) {
    const a = Number(e.amount)
    const next = run + a
    base.push(Math.min(run, next))
    up.push(a >= 0 ? a : null)
    down.push(a < 0 ? -a : null)
    total.push(null)
    run = next
  }
  base.push(0)
  up.push(null)
  down.push(null)
  total.push(to)

  const levels = [from, to, ...bridge.effects.reduce<number[]>((acc, e) => [...acc, (acc.length ? acc[acc.length - 1] : from) + Number(e.amount)], [])]
  const axisMin = bridgeAxisMin(Math.min(...levels), Math.max(...levels))

  const label = (i: number): string => {
    if (i === 0) return formatCompactDecimal(bridge.revenueFrom, { prefix: '£', lang })
    if (i === cats.length - 1) return formatCompactDecimal(bridge.revenueTo, { prefix: '£', lang })
    const e = bridge.effects[i - 1]
    return `${signedMoney(e.amount, lang)}\n${signedPct(e.pct, lang)}`
  }
  const lab = (color: string) => ({ show: true, position: 'top', color, fontSize: 12, formatter: (p: { dataIndex: number }) => label(p.dataIndex) })

  return {
    animation: false,
    grid: { left: 8, right: 8, top: 36, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis',
      confine: true,
      axisPointer: { type: 'shadow' },
      backgroundColor: c.labelBg,
      borderColor: c.gridLine,
      textStyle: { color: c.fgDefault, fontSize: 12 },
      formatter: (raw: unknown) => {
        const i = (raw as { dataIndex: number }[])[0]?.dataIndex ?? 0
        if (i === 0) return `<b>${cats[0]}</b><br/>${formatDecimal(bridge.revenueFrom, { prefix: '£', decimals: 0, lang })}`
        if (i === cats.length - 1) return `<b>${cats[i]}</b><br/>${formatDecimal(bridge.revenueTo, { prefix: '£', decimals: 0, lang })}`
        const e = bridge.effects[i - 1]
        return `<b>${cats[i]}</b><br/>${signedMoney(e.amount, lang)} (${signedPct(e.pct, lang)})`
      },
    },
    xAxis: { type: 'category', data: cats, axisTick: { show: false }, axisLine: { lineStyle: { color: c.gridLine } }, axisLabel: opts.narrow ? { color: c.fgMuted, interval: 0, rotate: 90, fontSize: 11 } : { color: c.fgMuted, interval: 0, width: 80, overflow: 'break' } },
    // Sumbu dipotong (bukan dari nol) agar efek yang kecil terhadap total tetap terlihat; subjudul kartu menyatakannya.
    yAxis: { type: 'value', min: axisMin, axisLabel: { color: c.fgMuted, formatter: (v: number) => axisLabel(v, lang) }, splitLine: { lineStyle: { color: c.gridLine, type: 'dashed' } } },
    series: [
      { id: 'base', type: 'bar', stack: 'wf', data: base, itemStyle: { color: 'transparent' }, silent: true, tooltip: { show: false } },
      { id: 'total', type: 'bar', stack: 'wf', barMaxWidth: 56, data: total, itemStyle: { color: c.total }, label: lab(c.fgDefault) },
      { id: 'up', type: 'bar', stack: 'wf', barMaxWidth: 56, data: up, itemStyle: { color: c.up }, label: lab(c.up) },
      { id: 'down', type: 'bar', stack: 'wf', barMaxWidth: 56, data: down, itemStyle: { color: c.down }, label: lab(c.down) },
    ],
  }
}

/** Batas bawah sumbu waterfall: 1/2/5 x 10^k di bawah (min - 1,5 x rentang), tidak pernah negatif; 0 bila rentang besar. */
export function bridgeAxisMin(min: number, max: number): number {
  const span = max - min
  if (!(min > 0) || !(span >= 0) || span > min * 0.5) return 0
  const target = Math.max(0, min - Math.max(span, min * 0.02) * 1.5)
  const mag = 10 ** Math.floor(Math.log10(target || 1))
  return Math.floor(target / mag) * mag
}
