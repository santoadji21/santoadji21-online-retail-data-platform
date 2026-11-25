import { UK, type CountryRow } from './countryInsights'

export type FlowGroup = 'country' | 'continent'

export interface FlowPeriodInput {
  id: string
  label: string
  partial: boolean
  rows: readonly CountryRow[]
}

export interface FlowSegment {
  key: string
  value: number
}

export interface FlowPeriod {
  id: string
  label: string
  partial: boolean
  total: number
  /** Urutan sama di semua periode (kunci tetap, nol bila tidak ada). */
  segments: FlowSegment[]
}

export const OTHERS = '__others__'

/**
 * Data untuk bagan aliran revenue: per periode, revenue per negara (atau benua), N kunci teratas menurut
 * total gabungan semua periode, sisanya menjadi "Others". `excludeUk` membuang UK dari semua periode.
 * Number() hanya untuk tinggi batang; kunci diurutkan konsisten supaya pita antarperiode nyambung.
 */
export function buildFlow(periods: readonly FlowPeriodInput[], opts: { group: FlowGroup; excludeUk?: boolean; top?: number }): { keys: string[]; periods: FlowPeriod[] } {
  const top = opts.top ?? 4
  const keyOf = (r: CountryRow) => (opts.group === 'continent' ? r.continent : r.country)
  const per = periods.map((p) => {
    const m = new Map<string, number>()
    for (const r of p.rows) {
      if (opts.excludeUk && r.country === UK) continue
      m.set(keyOf(r), (m.get(keyOf(r)) ?? 0) + Number(r.revenue))
    }
    return m
  })
  const total = new Map<string, number>()
  per.forEach((m) => m.forEach((v, k) => total.set(k, (total.get(k) ?? 0) + v)))
  const ranked = [...total.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k)
  const head = ranked.slice(0, top)
  const hasOthers = ranked.length > top
  const keys = hasOthers ? [...head, OTHERS] : head
  return {
    keys,
    periods: periods.map((p, i) => {
      const segs = keys.map((k) => {
        if (k === OTHERS) return { key: k, value: [...per[i].entries()].filter(([name]) => !head.includes(name)).reduce((s, [, v]) => s + v, 0) }
        return { key: k, value: per[i].get(k) ?? 0 }
      })
      return { id: p.id, label: p.label, partial: p.partial, total: segs.reduce((s, x) => s + x.value, 0), segments: segs }
    }),
  }
}
