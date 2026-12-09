import type { AcquisitionGrain, AcquisitionPoint, CountryRetention } from '../gql/customers'

/** Negara dengan kurang dari ini pelanggan ditandai "data tipis" (sama dengan halaman Negara). */
export const THIN_CUSTOMERS = 10

export interface PeriodRow {
  periodStart: string
  newCustomers: number
  returningCustomers: number
  partial: boolean
}

/** Tanggal ISO (YYYY-MM-DD) akhir periode kalender yang dimulai di periodStart. */
export function periodEnd(periodStart: string, grain: AcquisitionGrain): string {
  const y = Number(periodStart.slice(0, 4))
  const m = Number(periodStart.slice(5, 7))
  const last = grain === 'QUARTER' ? m + 2 : m
  const d = new Date(Date.UTC(y, last, 0))
  return d.toISOString().slice(0, 10)
}

/**
 * Menjumlahkan baris (periode, negara) menjadi satu baris per periode. Per periode, jumlah lintas negara valid untuk
 * keduanya karena tiap pelanggan hanya punya satu negara (negara transaksi pertama). Periode parsial: berakhir sesudah
 * dataTo, atau dimulai sebelum dataFrom.
 */
export function aggregatePeriods(points: readonly AcquisitionPoint[], grain: AcquisitionGrain, dataFrom: string, dataTo: string): PeriodRow[] {
  const by = new Map<string, PeriodRow>()
  for (const p of points) {
    const r = by.get(p.periodStart) ?? { periodStart: p.periodStart, newCustomers: 0, returningCustomers: 0, partial: false }
    r.newCustomers += p.newCustomers
    r.returningCustomers += p.returningCustomers
    by.set(p.periodStart, r)
  }
  const rows = [...by.values()].sort((a, b) => a.periodStart.localeCompare(b.periodStart))
  for (const r of rows) r.partial = periodEnd(r.periodStart, grain) > dataTo || r.periodStart < dataFrom
  return rows
}

/** Total pelanggan baru semua periode. Pelanggan returning sengaja tidak dijumlahkan (lihat skema API). */
export const totalNew = (rows: readonly PeriodRow[]) => rows.reduce((s, r) => s + r.newCustomers, 0)

/** Periode dengan pelanggan baru terbanyak (yang pertama bila seri). */
export function peakPeriod(rows: readonly PeriodRow[]): PeriodRow | null {
  let best: PeriodRow | null = null
  for (const r of rows) if (best === null || r.newCustomers > best.newCustomers) best = r
  return best
}

export type RetentionSortKey = 'country' | 'customers' | 'repeatCustomers' | 'repeatRatePct' | 'ordersPerCustomer'
export interface RetentionSort { key: RetentionSortKey; dir: 'asc' | 'desc' }

/** Urut di klien; seri dipecah dengan nama negara A-Z agar stabil. */
export function sortRetention(rows: readonly CountryRetention[], sort: RetentionSort): CountryRetention[] {
  const sign = sort.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const c = sort.key === 'country' ? a.country.localeCompare(b.country) : a[sort.key] - b[sort.key]
    return c !== 0 ? sign * c : a.country.localeCompare(b.country)
  })
}

export const isThin = (r: Pick<CountryRetention, 'customers'>) => r.customers < THIN_CUSTOMERS

/** Label periode: bulan "2010-10", kuartal kalender "2010 K4" / "2010 Q4" lewat fungsi label. */
export function periodLabel(periodStart: string, grain: AcquisitionGrain, quarterLabel: (year: string, q: number) => string): string {
  if (grain === 'MONTH') return periodStart.slice(0, 7)
  return quarterLabel(periodStart.slice(0, 4), Math.floor((Number(periodStart.slice(5, 7)) - 1) / 3) + 1)
}
