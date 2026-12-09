import { formatDecimal } from './format'
import type { Lang } from '../i18n'

/** Lift ke tingkat intensitas 0..4 (token matrix.*): <=1 netral (tidak lebih dari kebetulan). */
export function liftStep(lift: number): 0 | 1 | 2 | 3 | 4 {
  if (!(lift > 1)) return 0
  if (lift < 2) return 1
  if (lift < 5) return 2
  if (lift < 10) return 3
  return 4
}

/** Rasio 0..1 sebagai persen satu desimal, mis. 0.4231 -> "42,3%". */
export function ratioPct(ratio: number, lang?: Lang): string {
  return `${formatDecimal((ratio * 100).toFixed(1), { decimals: 1, lang })}%`
}

/** Angka desimal biasa (lift, support). */
export function fixed(n: number, decimals: number, lang?: Lang): string {
  return formatDecimal(n.toFixed(decimals), { decimals, lang })
}
