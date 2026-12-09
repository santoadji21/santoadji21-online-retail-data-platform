import type { YearForecast } from '../gql/analytics'

export interface FitRow {
  week: number
  weekStart: string
  actual: number
  model: number
  /** (aktual - model) / model * 100 */
  errPct: number
}

export interface FitSummary {
  rows: FitRow[]
  /** Rata-rata |selisih %| (MAPE) di dalam sampel; null bila tidak ada minggu yang dapat dibandingkan. */
  mape: number | null
  above: number
  below: number
}

/**
 * Prakiraan vs aktual pada minggu yang SUDAH diamati: model = revenue minggu yang sama tahun basis x laju
 * pertumbuhan (rasio musiman yang dipakai proyeksi). Laju dihitung dari minggu yang sama, jadi ini kecocokan
 * dalam sampel (bukan uji di luar sampel). Minggu parsial (aktual dan proyeksi sama-sama ada) dan minggu
 * tanpa basis atau tanpa penjualan dilewati. Number() hanya untuk plotting dan ringkasan.
 */
export function fitSummary(points: YearForecast['points'], basis: ReadonlyMap<number, string>, growthRatio: number): FitSummary {
  const rows: FitRow[] = []
  for (const p of points) {
    if (p.actual == null || p.projected != null) continue
    const a = Number(p.actual)
    const b = Number(basis.get(p.retailWeek))
    if (!(a > 0) || !(b > 0)) continue
    const model = b * growthRatio
    rows.push({ week: p.retailWeek, weekStart: p.weekStart, actual: a, model, errPct: ((a - model) / model) * 100 })
  }
  const mape = rows.length ? rows.reduce((s, r) => s + Math.abs(r.errPct), 0) / rows.length : null
  return { rows, mape, above: rows.filter((r) => r.errPct > 0).length, below: rows.filter((r) => r.errPct < 0).length }
}
