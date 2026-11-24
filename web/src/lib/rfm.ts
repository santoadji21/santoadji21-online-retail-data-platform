/** Nama segmen dari API (`customer_rfm.segment`) -> token warna `rfm.*` di tema -> label UI. */
export interface RfmSegmentMeta {
  name: string
  token: string
  label: string
}

export const RFM_SEGMENTS: readonly RfmSegmentMeta[] = [
  { name: 'Champions', token: 'rfm.champions', label: 'Champions' },
  { name: 'Loyal Customers', token: 'rfm.loyal', label: 'Pelanggan setia' },
  { name: 'New Customers', token: 'rfm.new', label: 'Pelanggan baru' },
  { name: 'Needs Attention', token: 'rfm.attention', label: 'Perlu perhatian' },
  { name: 'At Risk', token: 'rfm.atRisk', label: 'Berisiko' },
  { name: 'Lost', token: 'rfm.lost', label: 'Hilang' },
]
