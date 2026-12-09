import type { Lang } from '../../i18n'

const LOCALE: Record<Lang, string> = { id: 'id-ID', en: 'en-US' }

const d = (iso: string): Date => new Date(`${iso}T00:00:00Z`)

/** "1 Des" / "Dec 1" (tanpa tahun) atau "1 Des 2009" / "Dec 1, 2009" (dengan tahun). */
export function fmtShort(lang: Lang, iso: string, withYear = false): string {
  return d(iso).toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' })
}

/** Tanggal lengkap untuk aria-label: "1 Desember 2009" / "December 1, 2009". */
export function fmtFull(lang: Lang, iso: string): string {
  return d(iso).toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

/** Nama bulan kalender (0 = Januari) sesuai bahasa. */
export function monthName(lang: Lang, calendarMonth: number): string {
  return new Date(Date.UTC(2000, calendarMonth, 1)).toLocaleDateString(LOCALE[lang], { month: 'long', timeZone: 'UTC' })
}

/** Bulan kalender dari indeks bulan ritel; tahun fiskal mulai di `fiscalStartMonth` (1-12). */
export const calendarMonthOf = (index: number, fiscalStartMonth: number): number => (fiscalStartMonth - 1 + index) % 12

export function fmtRange(lang: Lang, from: string, to: string): string {
  return `${fmtShort(lang, from, true)} – ${fmtShort(lang, to, true)}`
}
