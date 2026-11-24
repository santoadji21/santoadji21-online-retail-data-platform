import type { RfmSummaryData } from './rfmTypes'

export const RFM: RfmSummaryData = {
  asOf: '2011-12-09',
  totalCustomers: 1000,
  totalRevenue: '1000000.00',
  segments: [
    { segment: 'Champions', customers: 200, revenue: '600000.00', revenueSharePct: 60, revenuePerCustomer: '3000.00' },
    { segment: 'Loyal Customers', customers: 300, revenue: '250000.50', revenueSharePct: 25, revenuePerCustomer: '833.33' },
    { segment: 'At Risk', customers: 300, revenue: '100000.00', revenueSharePct: 10, revenuePerCustomer: '333.33' },
    { segment: 'Lost', customers: 200, revenue: '49999.50', revenueSharePct: 5, revenuePerCustomer: '250.00' },
  ],
}
export const ALL = new Set(['Champions', 'Loyal Customers', 'At Risk', 'Lost'])
