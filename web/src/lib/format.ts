import { getLang, t, type Lang } from '../i18n'

export interface FormatDecimalOptions {
  /** Jumlah digit desimal (default 2). Pembulatan half-up dilakukan pada string. */
  decimals?: number
  /** Awalan mata uang, mis. "£". Tanda minus diletakkan sebelum awalan. */
  prefix?: string
  /** Bahasa pemisah angka; default bahasa aktif (store). Builder murni (grafik) mengirimnya eksplisit. */
  lang?: Lang
}

/** Pemisah per bahasa: id 1.234,56 dan en 1,234.56. */
const SEPARATORS: Record<Lang, { group: string; decimal: string }> = {
  id: { group: '.', decimal: ',' },
  en: { group: ',', decimal: '.' },
}

const DECIMAL_RE = /^([+-])?(\d+)(?:\.(\d+))?$/

/**
 * Memformat string Decimal dari API gaya Indonesia (titik ribuan, koma desimal)
 * tanpa konversi ke float, sehingga presisi penuh terjaga.
 */
export function formatDecimal(value: string, opts: FormatDecimalOptions = {}): string {
  const { decimals = 2, prefix = '', lang = getLang() } = opts
  const m = DECIMAL_RE.exec(value.trim())
  if (!m) return value

  const negative = m[1] === '-'
  let intPart = m[2].replace(/^0+(?=\d)/, '')
  let frac = m[3] ?? ''

  if (frac.length > decimals) {
    const roundUp = frac.charCodeAt(decimals) >= 53 // digit >= '5'
    frac = frac.slice(0, decimals)
    if (roundUp) {
      const bumped = (BigInt(intPart + frac) + 1n).toString().padStart(intPart.length + decimals, '0')
      intPart = bumped.slice(0, bumped.length - decimals)
      frac = bumped.slice(bumped.length - decimals)
    }
  } else {
    frac = frac.padEnd(decimals, '0')
  }

  const sep = SEPARATORS[lang]
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, sep.group)
  const isZero = /^0*$/.test(intPart + frac)
  const sign = negative && !isZero ? '-' : ''
  return `${sign}${prefix}${grouped}${decimals > 0 ? sep.decimal + frac : ''}`
}

/** Persen dari API (mis. 12.3 berarti 12,3%). null menjadi "tidak tersedia". */
export function formatPercent(v: number | null, opts: { lang?: Lang } = {}): string {
  const lang = opts.lang ?? getLang()
  if (v === null || v === undefined || !Number.isFinite(v)) return t(lang, 'common.notAvailable').toLowerCase()
  const text = v.toFixed(2)
  return `${(text === '-0.00' ? '0.00' : text).replace('.', SEPARATORS[lang].decimal)}%`
}

/**
 * Format ringkas untuk kartu/judul: >= 1.000.000 "£17,07M" (dua desimal), >= 1.000 "£579K"
 * (dibulatkan half-up), di bawah 1.000 formatDecimal biasa. Aritmetika BigInt pada sen, tanpa float.
 */
export function formatCompactDecimal(value: string, opts: { prefix?: string; lang?: Lang } = {}): string {
  const { prefix = '', lang = getLang() } = opts
  const m = DECIMAL_RE.exec(value.trim())
  if (!m) return value
  const frac = m[3] ?? ''
  // Sen, dibulatkan half-up pada digit ke-3 desimal.
  const cents = BigInt(m[2] + frac.slice(0, 2).padEnd(2, '0')) + (frac.length > 2 && frac.charCodeAt(2) >= 53 ? 1n : 0n)
  if (cents < 100_000n) return formatDecimal(value, { prefix, lang }) // < 1.000
  const sign = m[1] === '-' ? '-' : ''
  const sep = SEPARATORS[lang]
  const group = (n: bigint) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, sep.group)
  const roundDiv = (n: bigint, d: bigint) => (n + d / 2n) / d
  const thousands = roundDiv(cents, 100_000n) // sen -> ribuan pound
  if (thousands < 1000n) return `${sign}${prefix}${thousands}K`
  const hundredths = roundDiv(cents, 1_000_000n) // sen -> 0,01 juta pound
  const frac2 = (hundredths % 100n).toString().padStart(2, '0')
  return `${sign}${prefix}${group(hundredths / 100n)}${sep.decimal}${frac2}M`
}
