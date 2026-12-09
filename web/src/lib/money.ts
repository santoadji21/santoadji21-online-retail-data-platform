import { getLang } from '../i18n'

/** Persen satu desimal menurut bahasa aktif: id 12,3% dan en 12.3%. */
export const pct1 = (v: number) => `${v.toFixed(1).replace('.', getLang() === 'id' ? ',' : '.')}%`

/** Revenue string Decimal -> sen (BigInt), tanpa float. */
export function toCents(v: string): bigint {
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(v.trim())
  if (!m) return 0n
  const c = BigInt(m[2] + (m[3] ?? '').slice(0, 2).padEnd(2, '0'))
  return m[1] ? -c : c
}

/** Sen (BigInt) -> string Decimal dua desimal, tepat dan benar untuk negatif: -5n -> "-0.05". */
export function centsToDecimal(cents: bigint): string {
  const abs = cents < 0n ? -cents : cents
  return `${cents < 0n ? '-' : ''}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`
}
