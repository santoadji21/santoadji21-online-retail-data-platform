import type { MessageKey } from '../i18n'

/** Nama segmen dari API (`customer_rfm.segment`) -> token warna `rfm.*` di tema -> label UI. */
export interface RfmSegmentMeta {
  name: string
  token: string
  labelKey: MessageKey
}

export const RFM_SEGMENTS: readonly RfmSegmentMeta[] = [
  { name: 'Champions', token: 'rfm.champions', labelKey: 'rfm.seg.champions' },
  { name: 'Loyal Customers', token: 'rfm.loyal', labelKey: 'rfm.seg.loyal' },
  { name: 'New Customers', token: 'rfm.new', labelKey: 'rfm.seg.new' },
  { name: 'Needs Attention', token: 'rfm.attention', labelKey: 'rfm.seg.attention' },
  { name: 'At Risk', token: 'rfm.atRisk', labelKey: 'rfm.seg.atRisk' },
  { name: 'Lost', token: 'rfm.lost', labelKey: 'rfm.seg.lost' },
]

/** Label segmen sesuai bahasa; nama API yang tidak dikenal dikembalikan apa adanya. */
export function segmentLabel(t: (key: MessageKey) => string, apiName: string): string {
  const m = RFM_SEGMENTS.find((s) => s.name === apiName)
  return m ? t(m.labelKey) : apiName
}
