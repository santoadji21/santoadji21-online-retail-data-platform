import { RFM_SEGMENTS } from '../../lib/rfm'
import { colorVar } from '../../lib/tokenVar'
import { pct1 } from '../../lib/money'
import type { RfmSegmentRow } from './rfmTypes'

export interface SegmentLook {
  label: string
  /** Nilai CSS var token warna (tanpa hex). */
  color: string
}

/** Segmen tak dikenal dari API: token netral bg.subtle dan nama mentah sebagai label. */
export function segmentLook(name: string): SegmentLook {
  const m = RFM_SEGMENTS.find((s) => s.name === name)
  return m ? { label: m.label, color: colorVar(m.token) } : { label: name, color: colorVar('bg.subtle') }
}

export function activeRows(segments: readonly RfmSegmentRow[], active: ReadonlySet<string>) {
  return segments.filter((s) => active.has(s.segment))
}

/** Persen revenue segmen terhadap total aktif, satu desimal (half-up), murni BigInt sen. */
export function activeSharePct(cents: bigint, totalCents: bigint): { text: string; tenths: number } {
  if (totalCents <= 0n) return { text: pct1(0), tenths: 0 }
  const tenths = Number((cents * 2000n / totalCents + 1n) / 2n)
  return { text: `${Math.floor(tenths / 10)},${tenths % 10}%`, tenths }
}
