import { RFM_SEGMENTS } from '../../lib/rfm'
import type { RfmSegmentRow } from './rfmTypes'

export interface SegmentLook {
  label: string
  /** Nilai CSS var token warna (tanpa hex). */
  color: string
}

const cssVar = (token: string) => `var(--chakra-colors-${token.replace(/\./g, '-')})`

/** Segmen tak dikenal dari API: token netral bg.subtle dan nama mentah sebagai label. */
export function segmentLook(name: string): SegmentLook {
  const m = RFM_SEGMENTS.find((s) => s.name === name)
  return m ? { label: m.label, color: cssVar(m.token) } : { label: name, color: cssVar('bg.subtle') }
}

/** Persen gaya Indonesia, satu desimal: 12,3%. */
export const pct1 = (v: number) => `${v.toFixed(1).replace('.', ',')}%`

/** Revenue string Decimal -> sen (BigInt), tanpa float. */
export function toCents(v: string): bigint {
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(v.trim())
  if (!m) return 0n
  const c = BigInt(m[2] + (m[3] ?? '').slice(0, 2).padEnd(2, '0'))
  return m[1] ? -c : c
}

export function activeRows(segments: readonly RfmSegmentRow[], active: ReadonlySet<string>) {
  return segments.filter((s) => active.has(s.segment))
}
