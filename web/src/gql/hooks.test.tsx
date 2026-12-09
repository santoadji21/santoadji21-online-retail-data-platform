import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { graphqlClient } from './client'
import { CountrySummaryDocument, RfmSegmentsDocument, TopProductsDocument } from './generated'
import { useCountrySummaryQuery, useRfmSegmentsQuery, useTopProductsQuery } from './hooks'

const wrapper = ({ children }: { children: ReactNode }) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

describe('hook query baru', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('useCountrySummaryQuery mengirim dokumen dan variabel, lalu menampilkan data', async () => {
    const data = { countrySummary: [{ country: 'Germany', revenue: '10.00', orders: 1, customers: 1, sharePct: 1, yoyPct: null }] }
    const spy = vi.spyOn(graphqlClient, 'request').mockResolvedValue(data)
    const variables = { filter: { countries: ['Germany'] } }
    const { result } = renderHook(() => useCountrySummaryQuery(variables), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual(data))
    const arg = spy.mock.calls[0][0] as { document: unknown; variables: unknown }
    expect(arg.document).toBe(CountrySummaryDocument)
    expect(arg.variables).toEqual(variables)
  })

  it('useTopProductsQuery mengirim dokumen dan variabel, lalu menampilkan data', async () => {
    const data = { topProducts: [{ stockCode: 'A1', description: 'X', units: 2, revenue: '5.00', sharePct: 0.5 }] }
    const spy = vi.spyOn(graphqlClient, 'request').mockResolvedValue(data)
    const variables = { first: 8, excludeServiceCodes: true }
    const { result } = renderHook(() => useTopProductsQuery(variables), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual(data))
    const arg = spy.mock.calls[0][0] as { document: unknown; variables: unknown }
    expect(arg.document).toBe(TopProductsDocument)
    expect(arg.variables).toEqual(variables)
  })

  it('useRfmSegmentsQuery mengirim dokumen tanpa variabel, lalu menampilkan data', async () => {
    const data = { rfmSegments: { asOf: '2011-12-10', totalCustomers: 1, totalRevenue: '5.00', segments: [{ segment: 'Champions', customers: 1, revenue: '5.00', revenueSharePct: 1, revenuePerCustomer: '5.00' }] } }
    const spy = vi.spyOn(graphqlClient, 'request').mockResolvedValue(data)
    const { result } = renderHook(() => useRfmSegmentsQuery(), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual(data))
    const arg = spy.mock.calls[0][0] as { document: unknown }
    expect(arg.document).toBe(RfmSegmentsDocument)
  })
})
