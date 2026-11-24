export interface FormatDecimalOptions {
  /** Jumlah digit desimal (default 2). Pembulatan half-up dilakukan pada string. */
  decimals?: number
  /** Awalan mata uang, mis. "£". Tanda minus diletakkan sebelum awalan. */
  prefix?: string
}

const DECIMAL_RE = /^([+-])?(\d+)(?:\.(\d+))?$/

/**
 * Memformat string Decimal dari API gaya Indonesia (titik ribuan, koma desimal)
 * tanpa konversi ke float, sehingga presisi penuh terjaga.
 */
export function formatDecimal(value: string, opts: FormatDecimalOptions = {}): string {
  const { decimals = 2, prefix = '' } = opts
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

  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const isZero = /^0*$/.test(intPart + frac)
  const sign = negative && !isZero ? '-' : ''
  return `${sign}${prefix}${grouped}${decimals > 0 ? ',' + frac : ''}`
}

/** Persen dari API (mis. 12.3 berarti 12,3%). null menjadi "tidak tersedia". */
export function formatPercent(v: number | null): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'tidak tersedia'
  const text = v.toFixed(2)
  return `${(text === '-0.00' ? '0.00' : text).replace('.', ',')}%`
}
