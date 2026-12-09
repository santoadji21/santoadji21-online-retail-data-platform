export interface RfmSegmentRow {
  segment: string
  customers: number
  revenue: string
  revenueSharePct: number
  revenuePerCustomer: string
}

export interface RfmSummaryData {
  asOf: string
  segments: readonly RfmSegmentRow[]
  totalCustomers: number
  totalRevenue: string
}
