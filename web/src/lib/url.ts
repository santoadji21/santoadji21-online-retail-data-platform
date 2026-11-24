import dayjs from 'dayjs'
import customParseFormat from 'dayjs/plugin/customParseFormat'

dayjs.extend(customParseFormat)

/**
 * Grain yang ditawarkan UI pada irisan 2. Didefinisikan lokal (bukan dari enum `TimeGrain`
 * hasil codegen, yang belum punya QUARTER); nilai lain di URL dipaksa ke MONTH.
 */
export const GRAINS = ['MONTH', 'QUARTER', 'YEAR'] as const
export type Grain = (typeof GRAINS)[number]

export const GRAIN_LABEL: Record<Grain, string> = {
  MONTH: 'Bulanan',
  QUARTER: 'Kuartal',
  YEAR: 'Tahunan',
}

export interface FiltersState {
  from?: string
  to?: string
  grain: Grain
  countries: string[]
  compareLastYear: boolean
}

export const DEFAULT_FILTERS: FiltersState = {
  grain: 'MONTH',
  countries: [],
  compareLastYear: true, // default AKTIF sesuai desain pemilik; param URL `yoy=0` mematikan
}

// Sama dengan MaxCountries / MaxCountryLen di api/internal/store/sales_filter.go (panjang dalam rune).
export const MAX_COUNTRIES = 50
export const MAX_COUNTRY_LEN = 100

function normalizeCountries(list: readonly string[]): string[] {
  return [...new Set(list.filter((c) => c.trim() !== '' && [...c].length <= MAX_COUNTRY_LEN))].sort().slice(0, MAX_COUNTRIES)
}

function parseDate(v: string | null): string | undefined {
  if (!v) return undefined
  return dayjs(v, 'YYYY-MM-DD', true).isValid() ? v : undefined
}

/** Membaca query string; nilai rusak jatuh ke default. */
export function parseFilters(search: string): FiltersState {
  const p = new URLSearchParams(search)
  let from = parseDate(p.get('from'))
  let to = parseDate(p.get('to'))
  if (from && to && from > to) {
    from = undefined
    to = undefined
  }
  const g = p.get('grain')
  const grain = (GRAINS as readonly string[]).includes(g ?? '') ? (g as Grain) : DEFAULT_FILTERS.grain
  const countries = normalizeCountries(p.getAll('country'))
  return {
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    grain,
    countries,
    compareLastYear: p.get('yoy') === '0' ? false : p.get('yoy') === '1' ? true : DEFAULT_FILTERS.compareLastYear,
  }
}

/** Menulis query string ("?a=b" atau ""); nilai default dan countries kosong dihilangkan. */
export function serializeFilters(state: FiltersState): string {
  const p = new URLSearchParams()
  if (state.from) p.set('from', state.from)
  if (state.to) p.set('to', state.to)
  if (state.grain !== DEFAULT_FILTERS.grain) p.set('grain', state.grain)
  for (const c of normalizeCountries(state.countries)) p.append('country', c)
  if (state.compareLastYear !== DEFAULT_FILTERS.compareLastYear) p.set('yoy', state.compareLastYear ? '1' : '0')
  const s = p.toString()
  return s ? `?${s}` : ''
}
