import type { EChartsCoreOption } from 'echarts/core'
import type { GrowthBridge, YearForecast } from '../gql/analytics'
import type { FitRow } from './forecastFit'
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
  projected: 'forecast.line',
  band: 'forecast.line',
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
  /** 'weekly' (bawaan) atau 'cumulative': deret dijumlahkan berjalan (pita tidak digambar). */
  mode?: 'weekly' | 'cumulative'
  /** Tahun basis, untuk teks "vs TR {tahun}" di tooltip. */
  basisYear?: number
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
  const cum = opts.mode === 'cumulative'
  const running = (xs: (number | null)[]): (number | null)[] => {
    let acc = 0
    return xs.map((v) => (v === null ? null : (acc += v)))
  }
  const actualW = points.map((p) => num(p.actual))
  const actual = cum ? running(actualW) : actualW
  // Kumulatif: proyeksi melanjutkan dari jumlah aktual terakhir.
  const projectedW = points.map((p) => num(p.projected))
  let projected = projectedW
  if (cum) {
    let acc = 0
    projected = points.map((_, i) => {
      if (projectedW[i] === null) {
        if (actualW[i] !== null) acc += actualW[i] as number
        return null
      }
      // minggu parsial: aktual sudah terhitung di acc bila proyeksi mencakupnya (proyeksi >= aktual)
      acc += projectedW[i] as number
      return acc
    })
  }
  // Sambungkan proyeksi ke titik aktual terakhir agar garis tidak terputus secara visual.
  const lastActual = actual.reduce<number>((acc, v, i) => (v !== null ? i : acc), -1)
  const projPlot = projected.slice()
  if (lastActual >= 0 && projPlot[lastActual] === null && projPlot.slice(lastActual + 1).some((v) => v !== null)) projPlot[lastActual] = actual[lastActual]
  // Pita hanya untuk minggu tanpa aktual: pada minggu parsial pita API tidak dijepit dan bisa berada di bawah aktual.
  const showBand = (p: YearForecast['points'][number]) => p.actual == null && p.low != null && p.high != null
  const low = points.map((p) => (showBand(p) && !cum ? Number(p.low) : null))
  const band = points.map((p) => (showBand(p) && !cum ? Number(p.high) - Number(p.low) : null))
  const basisW = points.map((p) => num(opts.basis?.get(p.retailWeek)))
  const basis = cum ? running(basisW) : basisW
  const max = Math.max(0, ...(cum ? [...actual, ...projected, ...basis] : points.flatMap((p, i) => [actualW[i], num(p.high), projectedW[i], basisW[i]])).filter((v): v is number => v !== null))
  const observed = actualW.filter((v): v is number => v !== null && v > 0)
  const avg = observed.length && !cum ? observed.reduce((s, v) => s + v, 0) / observed.length : null

  const series: Record<string, unknown>[] = []
  if (basis.some((v) => v !== null)) {
    series.push({ id: 'basis', name: t(lang, 'analytics.fc.basis'), type: 'line', data: basis, showSymbol: false, smooth: false, lineStyle: { color: c.basis, width: 1.5, opacity: 0.7 }, itemStyle: { color: c.basis } })
  }
  series.push(
    { id: 'band-low', name: 'band-low', type: 'line', stack: 'band', data: low, showSymbol: false, silent: true, lineStyle: { opacity: 0 }, tooltip: { show: false } },
    { id: 'band', name: t(lang, 'analytics.fc.band'), type: 'line', stack: 'band', data: band, showSymbol: false, silent: true, lineStyle: { opacity: 0 }, areaStyle: { color: c.band, opacity: 0.16 }, itemStyle: { color: c.band } },
    {
      id: 'actual', name: t(lang, 'analytics.fc.actual'), type: 'line', data: actual, showSymbol: false, lineStyle: { color: c.actual, width: 2.5 }, itemStyle: { color: c.actual },
      // Isian area memudar ke warna panel (token), seperti kartu referensi.
      areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: c.actual }, { offset: 1, color: c.labelBg }] }, opacity: 0.22 },
      ...(avg !== null
        ? { markLine: { silent: true, symbol: 'none', animation: false, lineStyle: { color: c.projected, type: 'dashed', width: 1.5 }, label: { color: c.projected, fontSize: 11, fontWeight: 600, position: 'insideEndTop', formatter: t(lang, 'analytics.fc.avg') }, data: [{ yAxis: avg }] } }
        : {}),
    },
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
      borderWidth: 1,
      padding: [10, 14],
      transitionDuration: 0.2,
      textStyle: { color: c.fgDefault, fontSize: 12 },
      extraCssText: 'border-radius:14px;box-shadow:var(--chakra-shadows-pop);min-width:200px;',
      axisPointer: { type: 'line', lineStyle: { color: c.fgMuted, type: 'dashed', width: 1 } },
      formatter: (raw: unknown) => {
        const list = raw as { dataIndex: number }[]
        const i = list[0]?.dataIndex
        const p = points[i]
        if (!p) return ''
        const money = (n: number) => gbp(String(Math.round(n)), lang)
        // Baris: swatch garis (putus-putus untuk proyeksi), label, nilai tebal rata kanan.
        const row = (color: string, label: string, value: string) =>
          `<div style="display:flex;align-items:center;gap:8px;line-height:1.8"><span style="width:10px;height:10px;flex:none;border-radius:50%;background:${color}"></span><span style="color:${c.fgMuted}">${label}</span><b style="margin-left:auto;padding-left:16px;font-weight:600;font-variant-numeric:tabular-nums">${value}</b></div>`
        const rows: string[] = []
        const value = (w: number | null, cumV: number | null) => (cum ? cumV : w)
        const aV = value(actualW[i], actual[i])
        const pV = value(projectedW[i], projected[i])
        const bV = value(basisW[i], basis[i])
        // Pada minggu parsial aktual dan proyeksi sama-sama ada; kedua baris tampil.
        if (aV != null) rows.push(row(c.actual, t(lang, 'analytics.fc.actual'), money(aV)))
        if (pV != null) rows.push(row(c.projected, t(lang, 'analytics.fc.projected'), money(pV)))
        if (bV != null) rows.push(row(c.basis, t(lang, 'analytics.fc.basis'), money(bV)))
        // Selisih terhadap tahun basis (aktual bila ada, jika tidak proyeksi), dengan panah arah.
        const cmp = aV ?? pV
        if (cmp != null && bV != null && bV > 0) {
          const pct = ((cmp - bV) / bV) * 100
          const col = pct < 0 ? c.down : c.up
          rows.push(`<div style="margin-top:4px;padding-top:6px;border-top:1px solid ${c.gridLine};color:${col};font-weight:600">${pct < 0 ? '▼' : pct > 0 ? '▲' : ''} ${signedPct(pct, lang)} ${t(lang, 'analytics.fc.vsBasis', { basis: opts.basisYear ?? '' })}</div>`)
        }
        if (!cum && p.low != null && p.high != null && p.actual == null) rows.push(`<div style="display:flex;align-items:center;gap:8px;line-height:1.8"><span style="width:10px;height:10px;flex:none;border-radius:50%;background:${c.band};opacity:.45"></span><span style="color:${c.fgMuted}">${t(lang, 'analytics.fc.band')}</span><b style="margin-left:auto;padding-left:16px;font-weight:600;font-variant-numeric:tabular-nums">${gbp(p.low, lang)} – ${gbp(p.high, lang)}</b></div>`)
        const head = `<div style="padding-bottom:6px;margin-bottom:4px;border-bottom:1px solid ${c.gridLine}"><b style="font-weight:600">${t(lang, 'analytics.fc.week', { n: p.retailWeek })}</b> <span style="color:${c.fgMuted}">${p.weekStart}</span></div>`
        return head + rows.join('')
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
/** Penanda arah untuk label dan tooltip; sama dengan DeltaPill (▲/▼). Nol tidak bertanda. */
function arrow(amount: string): string {
  const v = Number(amount)
  return v > 0 ? '▲' : v < 0 ? '▼' : ''
}

export function buildBridgeOption(bridge: GrowthBridge, opts: { palette: InsightPalette; lang: Lang; narrow?: boolean }): EChartsCoreOption {
  const { palette: c, lang } = opts
  const from = Number(bridge.revenueFrom)
  const to = Number(bridge.revenueTo)
  const cats = [
    t(lang, 'analytics.br.from', { year: bridge.yearFrom }),
    ...bridge.effects.map((e) => bridgeEffectLabel(lang, e.key)),
    t(lang, 'analytics.br.to', { year: bridge.yearTo }),
  ]
  const running: number[] = [from]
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
    running.push(next)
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
    return `${arrow(e.amount)} ${signedMoney(e.amount, lang)}\n${signedPct(e.pct, lang)}`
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
      padding: [10, 14],
      extraCssText: 'border-radius:14px;box-shadow:var(--chakra-shadows-pop);',
      formatter: (raw: unknown) => {
        const i = (raw as { dataIndex: number }[])[0]?.dataIndex ?? 0
        const head = (swatch: string) =>
          `<div style="display:flex;align-items:center;gap:8px;padding-bottom:6px;margin-bottom:6px;border-bottom:1px solid ${c.gridLine}"><span style="width:10px;height:10px;border-radius:3px;flex:none;background:${swatch}"></span><span>${cats[i]}</span></div>`
        const big = (text: string, color: string) => `<div style="font-size:18px;font-weight:600;letter-spacing:-0.01em;font-variant-numeric:tabular-nums;color:${color}">${text}</div>`
        if (i === 0) return head(c.total) + big(formatDecimal(bridge.revenueFrom, { prefix: '£', decimals: 0, lang }), c.fgDefault)
        if (i === cats.length - 1) return head(c.total) + big(formatDecimal(bridge.revenueTo, { prefix: '£', decimals: 0, lang }), c.fgDefault)
        const e = bridge.effects[i - 1]
        const col = Number(e.amount) < 0 ? c.down : c.up
        const after = formatDecimal(String(Math.round(running[i])), { prefix: '£', decimals: 0, lang })
        return (
          head(col) +
          big(`${arrow(e.amount)} ${signedMoney(e.amount, lang)}`, col) +
          `<div style="line-height:1.7">${t(lang, 'analytics.br.of', { pct: signedPct(e.pct, lang) })}</div>` +
          `<div style="color:${c.fgMuted};line-height:1.7">${t(lang, 'analytics.br.after')}: <b style="font-weight:600;color:${c.fgDefault}">${after}</b></div>`
        )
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

/** Prakiraan vs aktual (minggu teramati): aktual (area) dan model basis x laju (garis putus-putus). */
export function buildFitOption(rows: FitRow[], opts: { palette: InsightPalette; lang: Lang }): EChartsCoreOption {
  const { palette: c, lang } = opts
  return {
    animation: false,
    grid: { left: 8, right: 16, top: 16, bottom: 28, containLabel: true },
    legend: { show: false },
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: c.labelBg,
      borderColor: c.gridLine,
      borderWidth: 1,
      padding: [10, 14],
      textStyle: { color: c.fgDefault, fontSize: 12 },
      extraCssText: 'border-radius:14px;box-shadow:var(--chakra-shadows-pop);',
      formatter: (raw: unknown) => {
        const r = rows[(raw as { dataIndex: number }[])[0]?.dataIndex ?? -1]
        if (!r) return ''
        const col = r.errPct < 0 ? c.down : c.up
        const money = (n: number) => gbp(String(Math.round(n)), lang)
        return (
          `<div style="padding-bottom:6px;margin-bottom:6px;border-bottom:1px solid ${c.gridLine}"><b>${t(lang, 'analytics.fc.week', { n: r.week })}</b> (${r.weekStart})</div>` +
          `<div style="line-height:1.7">${t(lang, 'analytics.fc.actual')}: <b style="font-weight:600">${money(r.actual)}</b></div>` +
          `<div style="line-height:1.7">${t(lang, 'analytics.fc.fit.model')}: <b style="font-weight:600">${money(r.model)}</b></div>` +
          `<div style="color:${col};font-weight:600;line-height:1.7">${r.errPct < 0 ? '▼' : '▲'} ${signedPct(r.errPct, lang)}</div>`
        )
      },
    },
    xAxis: { type: 'category', data: rows.map((r) => r.week), boundaryGap: false, axisLine: { lineStyle: { color: c.gridLine } }, axisLabel: { color: c.fgMuted, interval: 'auto' } },
    yAxis: { type: 'value', axisLabel: { color: c.fgMuted, formatter: (v: number) => axisLabel(v, lang) }, splitLine: { lineStyle: { color: c.gridLine, type: 'dashed' } } },
    series: [
      {
        id: 'fit-actual', name: t(lang, 'analytics.fc.actual'), type: 'line', data: rows.map((r) => r.actual), showSymbol: false, lineStyle: { color: c.actual, width: 2.5 }, itemStyle: { color: c.actual },
        areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: c.actual }, { offset: 1, color: c.labelBg }] }, opacity: 0.22 },
      },
      { id: 'fit-model', name: t(lang, 'analytics.fc.fit.model'), type: 'line', data: rows.map((r) => r.model), showSymbol: false, lineStyle: { color: c.projected, width: 2, type: 'dashed' }, itemStyle: { color: c.projected } },
    ],
  }
}
