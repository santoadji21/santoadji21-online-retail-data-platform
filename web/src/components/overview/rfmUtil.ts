import { getLang } from '../../i18n'
import { RFM_SEGMENTS } from '../../lib/rfm'
import { colorVar } from '../../lib/tokenVar'
import { pct1 } from '../../lib/money'
import type { RfmSegmentRow } from './rfmTypes'

/** Warna token segmen (CSS var); segmen tak dikenal dari API: token netral bg.subtle. Label: `segmentLabel(t, name)`. */
export function segmentColor(name: string): string {
  const m = RFM_SEGMENTS.find((s) => s.name === name)
  return colorVar(m ? m.token : 'bg.subtle')
}

/** Warna teks yang terbaca di atas isian `segmentColor(name)` (token rfmOn.*). */
export function segmentOnColor(name: string): string {
  const m = RFM_SEGMENTS.find((s) => s.name === name)
  return colorVar(m ? m.onToken : 'fg.default')
}

export function activeRows(segments: readonly RfmSegmentRow[], active: ReadonlySet<string>) {
  return segments.filter((s) => active.has(s.segment))
}

/** Persen revenue segmen terhadap total aktif, satu desimal (half-up), murni BigInt sen. */
export function activeSharePct(cents: bigint, totalCents: bigint): { text: string; tenths: number } {
  if (totalCents <= 0n) return { text: pct1(0), tenths: 0 }
  const tenths = Number((cents * 2000n / totalCents + 1n) / 2n)
  return { text: `${Math.floor(tenths / 10)}${getLang() === 'id' ? ',' : '.'}${tenths % 10}%`, tenths }
}
