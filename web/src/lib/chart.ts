import type { EChartsCoreOption } from 'echarts/core'
import type { SalesTrendQuery } from '../gql/generated'
import { formatCompactDecimal, formatDecimal, formatPercent } from './format'
import { t, tn, type Lang } from '../i18n'
import type { Grain } from './url'

export type TrendPointData = SalesTrendQuery['salesTrend'][number]

/** Warna aktual (string) untuk kanvas ECharts, dibaca dari token semantik oleh useChartColors. */
export interface TrendPalette {
  barFrom: string
  barTo: string
  lyFrom: string
  lyTo: string
  partialFill: string
  avgline: string
  /** Teks label rata-rata (kontras AA) dan latar solidnya (bg.panel), agar label tak menimpa batang. */
  avglineText: string
  labelBg: string
  fgMuted: string
  /** Teks utama tooltip. */
  fgDefault: string
  gridLine: string
}

/** Entri legenda yang bisa disembunyikan pengguna. */
export type LegendKey = 'revenue' | 'partial' | 'avg' | 'lastYear'

export interface TrendOptions {
  compareLastYear: boolean
  /** Entri legenda yang disembunyikan; sumbu Y tetap dihitung dari seluruh data agar tidak melompat. */
  hidden?: ReadonlySet<LegendKey>
  palette: TrendPalette
  grain?: Grain
  /** Bahasa teks DAN angka grafik; wajib, builder tidak membaca store. */
  lang: Lang
}

/** Token semantik yang dibutuhkan grafik tren, berurutan dengan kunci TrendPalette. */
export const TREND_COLOR_TOKENS = {
  barFrom: 'bar.from',
  barTo: 'bar.to',
  lyFrom: 'ly.from',
  lyTo: 'ly.to',
  partialFill: 'partial.fill',
  avgline: 'avgline',
  avglineText: 'avglineText',
  labelBg: 'bg.panel',
  fgMuted: 'fg.muted',
  fgDefault: 'fg.default',
  gridLine: 'grid.line',
} as const satisfies Record<keyof TrendPalette, string>

export function paletteFromColors(colors: Record<string, string>): TrendPalette {
  const out = {} as Record<string, string>
  for (const [key, token] of Object.entries(TREND_COLOR_TOKENS)) out[key] = colors[token]
  return out as unknown as TrendPalette
}

const DEC_RE = /^([+-])?(\d+)(?:\.(\d+))?$/

/**
 * Rata-rata revenue titik (satu-satunya agregasi frontend): BigInt dalam sen, dibulatkan half-up.
 * Mengembalikan string Decimal dua digit, atau null bila tidak ada titik valid.
 */
export function averageRevenue(points: readonly TrendPointData[]): string | null {
  let sum = 0n
  let n = 0n
  for (const p of points) {
    const m = DEC_RE.exec(p.revenue.trim())
    if (!m) continue
    const frac = m[3] ?? ''
    let cents = BigInt(m[2] + frac.slice(0, 2).padEnd(2, '0'))
    if (frac.length > 2 && frac.charCodeAt(2) >= 53) cents += 1n
    sum += m[1] === '-' ? -cents : cents
    n += 1n
  }
  if (n === 0n) return null
  // Setengah menjauhi nol: bulatkan nilai mutlak, lalu pasang kembali tandanya.
  const absSum = sum < 0n ? -sum : sum
  const abs = (absSum + n / 2n) / n
  const neg = sum < 0n && abs !== 0n
  const s = abs.toString().padStart(3, '0')
  return `${neg ? '-' : ''}${s.slice(0, -2)}.${s.slice(-2)}`
}

/** Langkah sumbu Y (1/2/5 x 10^k) terkecil yang menjaga garis grid <= 5. */
function niceStep(max: number): number {
  if (!(max > 0)) return 1
  for (let k = 0; k < 15; k++) {
    for (const m of [1, 2, 5]) {
      const step = m * 10 ** k
      if (Math.ceil(max / step) <= 5) return step
    }
  }
  return max
}

function axisLabel(v: number, lang: Lang): string {
  if (!Number.isFinite(v)) return ''
  const dec = lang === 'en' ? '.' : ','
  const unit = (n: number, d: number, suffix: string) => `${String(Math.round((n / d) * 10) / 10).replace('.', dec)}${suffix}`
  if (Math.abs(v) >= 1e6) return unit(v, 1e6, 'M')
  if (Math.abs(v) >= 1e3) return unit(v, 1e3, 'K')
  return String(v)
}

const gradient = (from: string, to: string) => ({
  type: 'linear',
  x: 0,
  y: 0,
  x2: 0,
  y2: 1,
  colorStops: [
    { offset: 0, color: from },
    { offset: 1, color: to },
  ],
})

/**
 * Catatan presisi: ECharts hanya menerima angka untuk posisi batang/garis, jadi string Decimal
 * dikonversi ke Number HANYA untuk plotting. Semua teks (tooltip, label) memakai string asli
 * lewat formatDecimal/formatCompactDecimal; satu-satunya agregasi adalah rata-rata untuk garis.
 */
export function buildTrendOption(points: readonly TrendPointData[], opts: TrendOptions): EChartsCoreOption {
  const { palette: c } = opts
  const { lang } = opts
  const avg = averageRevenue(points)
  // Lebar batang proporsional terhadap slot kategori (bukan piksel): 1 batang = 56% slot;
  // mode banding: 2 batang + celah 10% => masing-masing ~30% slot. barMaxWidth menahan grafik kuartal/tahun.
  // DAY (~600 batang) dan WEEK_RETAIL (~100): celah sempit, batang tipis. Sudut atas membulat sedikit (3 px), kecuali DAY.
  const hidden = opts.hidden ?? new Set<LegendKey>()
  const dense = opts.grain === 'DAY' || opts.grain === 'WEEK_RETAIL'
  const sizing = dense
    ? { barCategoryGap: opts.grain === 'DAY' ? '15%' : '25%', barGap: '0%', barMaxWidth: 28 }
    : { barCategoryGap: opts.compareLastYear ? '37%' : '44%', barGap: '10%', barMaxWidth: 28 }
  const radius = (_r: number) => (opts.grain === 'DAY' ? 0 : 3) // sudut atas membulat sedikit; DAY (~600 batang) tetap rata
  const series: Record<string, unknown>[] = [
    {
      name: t(lang, 'trend.revenue'),
      type: 'bar',
      ...sizing,
      data: points.map((p) =>
        hidden.has(p.isPartial ? 'partial' : 'revenue')
          ? null // disembunyikan lewat legenda: celah, bukan nol
          : p.isPartial
          ? {
              value: Number(p.revenue),
              itemStyle: {
                color: c.partialFill,
                borderRadius: [radius(9), radius(9), 0, 0],
              },
            }
          : { value: Number(p.revenue) },
      ),
      itemStyle: { color: gradient(c.barFrom, c.barTo), borderRadius: [radius(9), radius(9), 0, 0] },
      ...(avg === null || hidden.has('avg')
        ? {}
        : {
            markLine: {
              silent: true,
              symbol: 'none',
              data: [{ yAxis: Number(avg) }],
              lineStyle: { type: 'dashed', color: c.avgline, width: 1.5 },
              label: {
                show: true,
                position: 'insideEndTop',
                color: c.avglineText,
                backgroundColor: c.labelBg,
                borderColor: c.avgline,
                borderWidth: 1,
                padding: [2, 6],
                borderRadius: 4,
                formatter: () => t(lang, 'trend.average', { value: formatCompactDecimal(avg, { prefix: '£', lang }) }),
              },
            },
          }),
    },
  ]
  if (opts.compareLastYear && !hidden.has('lastYear')) {
    series.push({
      name: t(lang, 'trend.lastYear'),
      type: 'bar',
      ...sizing,
      data: points.map((p) => (p.lastYearRevenue === null ? null : Number(p.lastYearRevenue))), // null = celah, bukan nol
      itemStyle: { color: gradient(c.lyFrom, c.lyTo), borderRadius: [radius(6), radius(6), 0, 0] },
    })
  }
  const maxVal = Math.max(
    0,
    ...points.map((p) => Number(p.revenue)),
    ...(opts.compareLastYear ? points.map((p) => (p.lastYearRevenue === null ? 0 : Number(p.lastYearRevenue))) : []),
  )
  const step = niceStep(maxVal)
  return {
    animation: false,
    grid: { left: 16, right: 16, top: 24, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis',
      confine: true,
      // Kartu tooltip yang halus: sudut membulat, bayangan lembut (token tema), gerak pindah 0,25 dtk.
      backgroundColor: c.labelBg,
      borderColor: c.gridLine,
      borderWidth: 1,
      padding: [10, 14],
      transitionDuration: 0.25,
      textStyle: { color: c.fgDefault, fontSize: 13 },
      extraCssText: 'border-radius:14px;box-shadow:var(--chakra-shadows-pop);',
      axisPointer: { type: 'shadow', shadowStyle: { color: c.gridLine, opacity: 0.25 } },
      formatter: (params: unknown) => {
        const first = (Array.isArray(params) ? params[0] : params) as { dataIndex: number }
        const p = points[first.dataIndex]
        return p ? trendTooltip(p, opts.compareLastYear, lang, c, opts.grain) : ''
      },
    },
    xAxis: {
      type: 'category',
      data: points.map((p) => p.period),
      axisLine: { lineStyle: { color: c.gridLine } },
      axisTick: { show: false },
      axisLabel: { color: c.fgMuted, ...(dense ? {} : { interval: opts.grain === 'MONTH' ? 2 : 0 }), hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: Math.max(step, Math.ceil(maxVal / step) * step),
      interval: step,
      splitLine: { lineStyle: { type: 'dotted', color: c.gridLine } },
      axisLabel: { color: c.fgMuted, formatter: (v: number) => axisLabel(v, lang) },
    },
    series,
  }
}

/** Teks tooltip (HTML aman: hanya angka terformat dan label tetap). Dengan `palette`: judul bergaris pemisah dan kotak warna seri. */
export function trendTooltip(p: TrendPointData, compareLastYear: boolean, lang: Lang, palette?: TrendPalette, grain?: Grain): string {
  const val = (s: string) => `<b style="font-weight:600">${s}</b>`
  const row = (swatch: string | undefined, text: string) =>
    `<div style="display:flex;align-items:center;gap:8px;line-height:1.7">${
      palette && swatch ? `<span style="width:10px;height:10px;border-radius:3px;flex:none;background:${escapeHtml(swatch)}"></span>` : ''
    }<span>${text}</span></div>`
  // Minggu retail: label API ("2011-W45") ditambah rentang Minggu-Sabtu; harian: periode sudah berupa tanggal.
  const title = grain === 'WEEK_RETAIL' ? `${p.period} (${p.periodStart} – ${p.periodEnd})` : p.period
  const head = palette
    ? `<div style="font-weight:400;padding-bottom:6px;margin-bottom:4px;border-bottom:1px solid ${escapeHtml(palette.gridLine)}">${escapeHtml(title)}</div>`
    : `<div>${escapeHtml(title)}</div>`
  const rows = [row(p.isPartial ? palette?.partialFill : palette?.barTo, `${t(lang, 'trend.revenue')}: ${val(formatDecimal(p.revenue, { prefix: '£', lang }))}`)]
  if (compareLastYear) {
    rows.push(
      row(palette?.lyTo, `${t(lang, 'trend.lastYear')}: ${val(p.lastYearRevenue === null ? t(lang, 'trend.na') : formatDecimal(p.lastYearRevenue, { prefix: '£', lang }))}`),
      row(undefined, `YoY: ${val(formatPercent(p.yoyPct, { lang }))}`),
    )
  }
  if (p.isPartial) rows.push(row(undefined, `<i>${t(lang, 'trend.partialPeriod')}</i>`))
  return head + rows.join('')
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

/** Deskripsi teks untuk pembaca layar; hanya label dan jumlah titik, tanpa angka uang. */
export function describeTrend(points: readonly TrendPointData[], grain: Grain, lang: Lang): string {
  if (points.length === 0) return t(lang, 'trend.describeEmpty')
  return tn(lang, points.some((p) => p.isPartial) ? 'trend.describePartial' : 'trend.describe', points.length, {
    grain: t(lang, `trend.grainAdj.${grain}`),
    from: points[0].period,
    to: points[points.length - 1].period,
  })
}
