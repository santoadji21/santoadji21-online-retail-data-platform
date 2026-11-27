import { afterEach, describe, expect, it } from 'vitest'
import { useLangStore } from '../i18n'
import { averageRevenue, buildTrendOption as build, describeTrend, trendTooltip, type TrendPalette, type TrendPointData } from './chart'
import { readFileSync } from 'node:fs'

const palette: TrendPalette = {
  barFrom: 'c-bar-from', barTo: 'c-bar-to', lyFrom: 'c-ly-from', lyTo: 'c-ly-to',
  partialFill: 'c-pfill', avgline: 'c-avg', avglineText: 'c-avgtext', labelBg: 'c-labelbg', fgMuted: 'c-muted', fgDefault: 'c-fg', gridLine: 'c-grid',
}
const buildTrendOption = (points: readonly TrendPointData[], o: { compareLastYear: boolean; grain?: 'DAY' | 'WEEK_RETAIL' | 'MONTH' | 'QUARTER' | 'YEAR' }) => build(points, { ...o, palette, lang: 'id' })

const pts: TrendPointData[] = [
  { period: '2010-12', periodStart: '2010-12-01', periodEnd: '2010-12-31', revenue: '1000.50', orders: 1, units: 2, customers: 1, lastYearRevenue: '900.25', yoyPct: 11.13, isPartial: false },
  { period: '2011-12', periodStart: '2011-12-01', periodEnd: '2011-12-31', revenue: '500.00', orders: 1, units: 2, customers: 1, lastYearRevenue: null, yoyPct: null, isPartial: true },
]

describe('buildTrendOption', () => {
  it('menandai titik parsial dengan gaya berbeda dari titik penuh', () => {
    const o = buildTrendOption(pts, { compareLastYear: false })
    const data = (o.series as any[])[0].data
    expect(data[0].itemStyle).toBeUndefined()
    expect(data[1].itemStyle.color).toBe('c-pfill')
    expect(data[1].itemStyle.borderType).toBeUndefined()
    expect(data[1].itemStyle.borderColor).toBeUndefined()
  })

  it('tanpa bandingkan tahun lalu: hanya satu seri', () => {
    expect((buildTrendOption(pts, { compareLastYear: false }).series as any[]).length).toBe(1)
  })

  it('overlay LY membuang titik null (celah, bukan nol)', () => {
    const series = buildTrendOption(pts, { compareLastYear: true }).series as any[]
    expect(series.length).toBe(2)
    expect(series[1].data[0]).toBe(900.25)
    expect(series[1].data[1]).toBeNull()
    expect(series[1].name).toBe('Tahun lalu')
    expect(series[1].type).toBe('bar')
  })

  it('sumbu x memakai label period', () => {
    expect((buildTrendOption(pts, { compareLastYear: false }).xAxis as any).data).toEqual(['2010-12', '2011-12'])
  })
})

describe('grain DAY dan WEEK_RETAIL', () => {
  it('batang tipis, tanpa sudut membulat pada DAY, label sumbu otomatis', () => {
    const o = buildTrendOption(pts, { compareLastYear: true, grain: 'DAY' })
    const s = (o.series as any[])[0]
    expect(s.barCategoryGap).toBe('15%')
    expect(s.itemStyle.borderRadius).toEqual([0, 0, 0, 0])
    expect((o.xAxis as any).axisLabel.interval).toBeUndefined()
    expect((o.xAxis as any).axisLabel.hideOverlap).toBe(true)
  })
  it('WEEK_RETAIL: sudut kecil, label sumbu otomatis; MONTH tetap interval 2', () => {
    const w = buildTrendOption(pts, { compareLastYear: false, grain: 'WEEK_RETAIL' })
    expect((w.series as any[])[0].itemStyle.borderRadius).toEqual([3, 3, 0, 0])
    expect((w.xAxis as any).axisLabel.interval).toBeUndefined()
    expect((buildTrendOption(pts, { compareLastYear: false, grain: 'MONTH' }).xAxis as any).axisLabel.interval).toBe(2)
  })
  it('tooltip minggu retail memuat rentang tanggal; null LY/YoY tampil tidak tersedia', () => {
    const wk: TrendPointData = { ...pts[1], period: '2011-W45', periodStart: '2011-11-06', periodEnd: '2011-11-12' }
    const html = trendTooltip(wk, true, 'id', palette, 'WEEK_RETAIL')
    expect(html).toContain('2011-W45 (2011-11-06 – 2011-11-12)')
    expect(html).toContain('tidak tersedia')
    expect(trendTooltip(wk, true, 'id', palette, 'DAY')).not.toContain('2011-11-06')
  })
  it('deskripsi', () => {
    expect(describeTrend([pts[0]], 'DAY', 'en')).toContain('daily revenue')
    expect(describeTrend([pts[0]], 'WEEK_RETAIL', 'id')).toContain('Mingguan')
  })
})

/** Teks polos tooltip: buang tag HTML (nilai ditebalkan dengan <b>). */
const plain = (h: string) => h.replace(/<[^>]+>/g, '')

describe('trendTooltip', () => {
  it('judul tidak tebal dan nilai tebal', () => {
    const h = trendTooltip(pts[0], true, 'id', palette)
    expect(h).toContain('font-weight:400')
    expect(h).not.toContain('font-weight:600;padding')
    expect(h).toMatch(/Revenue: <b style="font-weight:600">£1\.000,50<\/b>/)
    expect(h).toMatch(/YoY: <b style="font-weight:600">/)
  })
  it('dengan palet: judul bergaris pemisah dan kotak warna seri; tanpa palet tetap teks polos', () => {
    const styled = trendTooltip(pts[1], true, 'id', palette)
    expect(styled).toContain('border-bottom:1px solid c-grid')
    expect(styled).toContain('background:c-pfill')
    expect(styled).toContain('background:c-ly-to')
    expect(trendTooltip(pts[1], true, 'id')).not.toContain('background:')
  })
  it('opsi tooltip: kartu bulat, bayangan token tema, gerak halus', () => {
    const tip = (buildTrendOption(pts, { compareLastYear: false }).tooltip as any)
    expect(tip.backgroundColor).toBe('c-labelbg')
    expect(tip.transitionDuration).toBeGreaterThan(0)
    expect(tip.extraCssText).toContain('border-radius')
    expect(tip.extraCssText).toContain('var(--chakra-shadows-pop)')
  })
  it('memformat dari string asli dan menandai parsial / LY tidak tersedia', () => {
    const t = trendTooltip(pts[1], true, 'id')
    expect(t).toContain('500,00')
    expect(t).toContain('Periode parsial')
    expect(t).toContain('tidak tersedia')
  })
  it('titik penuh: LY dan YoY dari API', () => {
    const t = trendTooltip(pts[0], true, 'id')
    expect(t).toContain('1.000,50')
    expect(t).toContain('900,25')
    expect(t).toContain('11,13%')
    expect(t).not.toContain('Periode parsial')
  })
})

describe('tambahan', () => {
  it('period di-escape pada tooltip', () => {
    const t = trendTooltip({ ...pts[0], period: '<img src=x onerror=1>' }, false, 'id')
    expect(t).not.toContain('<img')
    expect(t).toContain('&lt;img')
  })
  it('label sumbu y memakai format Indonesia', () => {
    const f = (buildTrendOption(pts, { compareLastYear: false }).yAxis as any).axisLabel.formatter
    expect(f(1000000)).toBe('1M')
    expect(f(2000000)).toBe('2M')
    expect(f(1500000)).toBe('1,5M')
    expect(f(0)).toBe('0')
  })
  it('describeTrend', () => {
    const d = describeTrend(pts, 'MONTH', 'id')
    expect(d).toContain('Bulanan')
    expect(d).toContain('2 titik')
    expect(d).toContain('periode parsial')
    expect(describeTrend([pts[0]], 'MONTH', 'id')).not.toContain('parsial')
  })
})

describe('lebar batang proporsional', () => {
  it('tanpa barWidth tetap; barCategoryGap dan barMaxWidth ada, kedua mode', () => {
    for (const compareLastYear of [false, true]) {
      for (const s of buildTrendOption(pts, { compareLastYear }).series as any[]) {
        expect(s.barWidth).toBeUndefined()
        expect(s.barCategoryGap).toMatch(/%$/)
        expect(typeof s.barMaxWidth).toBe('number')
      }
    }
  })
  it('mode banding: celah kategori lebih besar agar dua batang masing-masing ~30% slot', () => {
    const single = (buildTrendOption(pts, { compareLastYear: false }).series as any[])[0]
    const both = (buildTrendOption(pts, { compareLastYear: true }).series as any[])[0]
    expect(single.barCategoryGap).toBe('44%') // 1 batang = 56% slot
    expect(both.barCategoryGap).toBe('37%') // 2b + 0,1b + 37% = 100% -> b = 30%
    expect(both.barGap).toBe('10%')
  })
})

describe('tema dan rata-rata', () => {
  it('batang revenue bergradien bar.from -> bar.to dan sudut atasnya membulat sedikit', () => {
    const s = (buildTrendOption(pts, { compareLastYear: false }).series as any[])[0]
    expect(s.name).toBe('Revenue')
    expect(s.itemStyle.color.colorStops.map((c: any) => c.color)).toEqual(['c-bar-from', 'c-bar-to'])
    expect(s.itemStyle.borderRadius).toEqual([3, 3, 0, 0])
  })
  it('seri Tahun lalu hanya bila compareLastYear, lebih tipis, gradien ly', () => {
    const o = buildTrendOption(pts, { compareLastYear: true }).series as any[]
    expect(o[1].itemStyle.color.colorStops.map((c: any) => c.color)).toEqual(['c-ly-from', 'c-ly-to'])
    expect(o.filter((x) => x.type === 'bar')).toHaveLength(2)
    expect(o[0].barGap).toBeDefined()
    expect(o[1].barGap).toBe(o[0].barGap)
    expect((buildTrendOption(pts, { compareLastYear: false }).series as any[]).some((x) => x.name === 'Tahun lalu')).toBe(false)
  })
  it('markLine rata-rata putus-putus, nilai sama dengan rata-rata titik, label ringkas', () => {
    const s = (buildTrendOption(pts, { compareLastYear: false }).series as any[])[0]
    const line = s.markLine.data[0]
    expect(line.yAxis).toBeCloseTo(750.25, 5)
    expect(s.markLine.lineStyle.type).toBe('dashed')
    expect(s.markLine.lineStyle.color).toBe('c-avg')
    expect(s.markLine.label.formatter()).toBe('Rata-rata £750,25')
  })
  it('averageRevenue memakai BigInt sen dari string, null bila kosong', () => {
    expect(averageRevenue(pts)).toBe('750.25')
    expect(averageRevenue([])).toBeNull()
    expect(averageRevenue([{ ...pts[0], revenue: '0.01' }, { ...pts[0], revenue: '0.02' }])).toBe('0.02')
  })
  it('averageRevenue membulatkan setengah menjauhi nol, simetris untuk negatif', () => {
    const r = (...v: string[]) => averageRevenue(v.map((revenue) => ({ ...pts[0], revenue })))
    expect(r('0.01', '0.02')).toBe('0.02')
    expect(r('-0.01', '-0.02')).toBe('-0.02')
    expect(r('-0.01', '0.00')).toBe('-0.01')
    expect(r('-1.00', '-2.00', '-0.01')).toBe('-1.00')
  })
  it('sumbu y: langkah 1/2/5 x 10^k, maksimal 5 garis grid', () => {
    const big = pts.map((p) => ({ ...p, revenue: '1800000.00', lastYearRevenue: null }))
    const y = buildTrendOption(big, { compareLastYear: false }).yAxis as any
    expect(y.interval).toBe(500000)
    expect(y.max / y.interval).toBeLessThanOrEqual(5)
    expect(y.splitLine.lineStyle.type).toBe('dotted')
  })
  it('label x: tiap ke-3 untuk bulanan, semua untuk grain lain', () => {
    expect((buildTrendOption(pts, { compareLastYear: false, grain: 'MONTH' }).xAxis as any).axisLabel.interval).toBe(2)
    expect((buildTrendOption(pts, { compareLastYear: false, grain: 'YEAR' }).xAxis as any).axisLabel.interval).toBe(0)
    for (const grain of ['MONTH', 'YEAR'] as const) expect((buildTrendOption(pts, { compareLastYear: false, grain }).xAxis as any).axisLabel.hideOverlap).toBe(true)
  })
  it('tidak ada literal warna di berkas chart.ts', () => {
    const src = readFileSync(__dirname + '/chart.ts', 'utf8')
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/)
  })
})

describe('bahasa en', () => {
  const en = (o: { compareLastYear: boolean }) => build(pts, { ...o, palette, lang: 'en' })
  afterEach(() => useLangStore.getState().setLang('id'))

  it('nama seri, tooltip, dan deskripsi berbahasa Inggris', () => {
    useLangStore.getState().setLang('en')
    const series = en({ compareLastYear: true }).series as any[]
    expect(series.map((s) => s.name)).toEqual(['Revenue', 'Last year'])
    const tip = plain(trendTooltip(pts[0], true, 'en'))
    expect(tip).toContain('Last year: £900.25')
    expect(plain(trendTooltip(pts[1], true, 'en'))).toContain('Last year: not available')
    expect(plain(trendTooltip(pts[1], true, 'en'))).toContain('Partial period')
    expect(describeTrend(pts, 'MONTH', 'en')).toBe('Bar chart of monthly revenue trend, 2 points, from 2010-12 to 2011-12. Includes a partial period.')
    expect(describeTrend([], 'MONTH', 'en')).toBe('The revenue trend chart is empty')
  })
  it('label rata-rata dan sumbu memakai format angka en', () => {
    useLangStore.getState().setLang('en')
    const big = [{ ...pts[0], revenue: '683400.00' }]
    const o = build(big, { compareLastYear: false, palette, lang: 'en' })
    expect(((o.series as any[])[0].markLine.label.formatter as () => string)()).toBe('Average £683K')
    const f = (o.yAxis as any).axisLabel.formatter
    expect(f(1500000)).toBe('1.5M')
  })
  it('id eksplisit: teks dan angka id walau store en', () => {
    useLangStore.getState().setLang('en')
    expect(describeTrend(pts, 'MONTH', 'id')).toContain('Bulanan')
    expect(plain(trendTooltip(pts[0], true, 'id'))).toContain('Revenue: £1.000,50')
    expect(((buildTrendOption(pts, { compareLastYear: false }).yAxis as any).axisLabel.formatter)(1500000)).toBe('1,5M')
  })
  it('builder murni: lang en dengan store id memberi teks DAN angka en', () => {
    useLangStore.getState().setLang('id')
    expect(plain(trendTooltip(pts[0], true, 'en'))).toContain('Revenue: £1,000.50')
    expect(plain(trendTooltip(pts[0], true, 'en'))).toContain('YoY: 11.13%')
    const big = [{ ...pts[0], revenue: '1700000.00' }]
    const o = build(big, { compareLastYear: false, palette, lang: 'en' })
    expect(((o.series as any[])[0].markLine.label.formatter as () => string)()).toBe('Average £1.70M')
  })
  it('deskripsi: bentuk jamak en untuk 0/1/2 titik, id tetap', () => {
    expect(describeTrend([], 'YEAR', 'en')).toBe('The revenue trend chart is empty')
    expect(describeTrend([pts[0]], 'QUARTER', 'en')).toBe('Bar chart of quarterly revenue trend, 1 point, from 2010-12 to 2010-12.')
    expect(describeTrend(pts, 'YEAR', 'en')).toContain('yearly revenue trend, 2 points')
    expect(describeTrend([pts[0]], 'QUARTER', 'id')).toBe('Grafik batang tren revenue Kuartal, 1 titik, dari 2010-12 sampai 2010-12.')
  })
})

describe('label rata-rata', () => {
  it('memakai latar solid bg.panel, teks avglineText, dengan padding dan radius', () => {
    const pts = [{ periodStart: '2011-01-01', revenue: '100.00' }, { periodStart: '2011-02-01', revenue: '300.00' }] as unknown as TrendPointData[]
    const o = build(pts, { compareLastYear: false, palette, lang: 'id' }) as { series: { markLine?: { label: Record<string, unknown> } }[] }
    const label = o.series[0].markLine!.label
    expect(label).toMatchObject({ color: 'c-avgtext', backgroundColor: 'c-labelbg', borderRadius: 4 })
    expect(label.padding).toBeTruthy()
  })
})
