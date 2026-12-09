/** Turunan portofolio per negara dari `countrySummary`. Number() hanya untuk peringkat dan tampilan. */
export interface CountryRow {
  country: string
  continent: string
  revenue: string
  orders: number
  customers: number
  sharePct: number
  yoyPct: number | null
}

/** Negara dengan pelanggan di bawah ini ditandai "data tipis": rasio dan YoY-nya bising. */
export const MIN_CUSTOMERS = 10
/** Minimum pesanan agar AOV layak dibandingkan. */
export const MIN_ORDERS = 20

export const UK = 'United Kingdom'

export interface Derived extends CountryRow {
  rev: number
  aov: number | null
  revPerCustomer: number | null
  ordersPerCustomer: number | null
  thin: boolean
}

export function derive(rows: readonly CountryRow[]): Derived[] {
  return rows.map((r) => {
    const rev = Number(r.revenue)
    return {
      ...r,
      rev,
      aov: r.orders > 0 ? rev / r.orders : null,
      revPerCustomer: r.customers > 0 ? rev / r.customers : null,
      ordersPerCustomer: r.customers > 0 ? r.orders / r.customers : null,
      thin: r.customers < MIN_CUSTOMERS,
    }
  })
}

export interface ContinentStat {
  continent: string
  revenue: number
  /** Porsi terhadap total yang disertakan (0..100). */
  sharePct: number
  orders: number
  countries: number
  aov: number | null
}

/** Ringkasan per benua; `excludeUk` membuang UK dari pembilang dan penyebut agar benua lain terbaca. */
export function continentSummary(rows: readonly CountryRow[], opts: { excludeUk?: boolean } = {}): ContinentStat[] {
  const use = rows.filter((r) => !(opts.excludeUk && r.country === UK))
  const total = use.reduce((s, r) => s + Number(r.revenue), 0)
  const map = new Map<string, { revenue: number; orders: number; countries: number }>()
  for (const r of use) {
    const c = map.get(r.continent) ?? { revenue: 0, orders: 0, countries: 0 }
    c.revenue += Number(r.revenue)
    c.orders += r.orders
    c.countries += 1
    map.set(r.continent, c)
  }
  return [...map.entries()]
    .map(([continent, c]) => ({
      continent,
      revenue: c.revenue,
      sharePct: total > 0 ? (c.revenue / total) * 100 : 0,
      orders: c.orders,
      countries: c.countries,
      aov: c.orders > 0 ? c.revenue / c.orders : null,
    }))
    .sort((a, b) => b.revenue - a.revenue || a.continent.localeCompare(b.continent))
}

export interface Insights {
  top1: { country: string; sharePct: number } | null
  top3Pct: number
  /** Indeks Herfindahl 0..10000 atas porsi revenue negara. */
  hhi: number
  bestGrowth: Derived | null
  worstGrowth: Derived | null
  topAov: Derived | null
  mostLoyal: Derived | null
  thinCount: number
  total: number
}

const max = <T,>(xs: T[], f: (x: T) => number): T | null => xs.reduce<T | null>((b, x) => (b === null || f(x) > f(b) ? x : b), null)

export function insights(rows: readonly CountryRow[]): Insights {
  const d = derive(rows)
  const byShare = [...d].sort((a, b) => b.sharePct - a.sharePct)
  const growth = d.filter((r) => !r.thin && r.yoyPct !== null)
  return {
    top1: byShare[0] ? { country: byShare[0].country, sharePct: byShare[0].sharePct } : null,
    top3Pct: byShare.slice(0, 3).reduce((s, r) => s + r.sharePct, 0),
    hhi: d.reduce((s, r) => s + r.sharePct * r.sharePct, 0),
    bestGrowth: max(growth, (r) => r.yoyPct as number),
    worstGrowth: max(growth, (r) => -(r.yoyPct as number)),
    topAov: max(d.filter((r) => r.orders >= MIN_ORDERS && r.aov !== null), (r) => r.aov as number),
    mostLoyal: max(d.filter((r) => !r.thin && r.ordersPerCustomer !== null), (r) => r.ordersPerCustomer as number),
    thinCount: d.filter((r) => r.thin).length,
    total: d.length,
  }
}

export type SortKey = 'country' | 'revenue' | 'sharePct' | 'orders' | 'customers' | 'aov' | 'revPerCustomer' | 'ordersPerCustomer' | 'yoyPct'

export function sortRows(rows: readonly Derived[], key: SortKey, dir: 'asc' | 'desc'): Derived[] {
  const val = (r: Derived): number | string | null =>
    key === 'country' ? r.country : key === 'revenue' ? r.rev : (r[key] as number | null)
  const sign = dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const x = val(a)
    const y = val(b)
    // Nilai kosong (null) selalu di akhir, apa pun arahnya.
    if (x === null && y === null) return a.country.localeCompare(b.country)
    if (x === null) return 1
    if (y === null) return -1
    const c = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number)
    return c !== 0 ? sign * c : a.country.localeCompare(b.country)
  })
}
