import { act, cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLangStore } from '../i18n'
import { useFiltersStore } from '../state/filters'
import { KPIS, mockGraphql, renderWithLang } from '../test/helpers'
import { Overview } from './Overview'

vi.mock('../components/TrendChartCanvas', () => ({ default: () => <div data-testid="chart" /> }))
vi.mock('../components/overview/HexMap', () => ({ HexMap: () => <div data-testid="hexmap" /> }))

const ok = (b: { query: string }) => {
  if (b.query.includes('salesTrend')) return { salesTrend: [{ period: '2011-12', periodStart: '2011-12-01', periodEnd: '2011-12-31', revenue: '500.00', orders: 1, units: 1, customers: 1, lastYearRevenue: null, yoyPct: null, isPartial: true }] }
  if (b.query.includes('countrySummary')) return { countrySummary: [{ country: 'France', revenue: '500000.00', orders: 9, customers: 9, sharePct: 2.9, yoyPct: null }] }
  if (b.query.includes('topProducts')) return { topProducts: [{ stockCode: '85123A', description: 'WHITE HANGING HEART', units: 1, revenue: '1000.00', sharePct: 1.5 }] }
  if (b.query.includes('rfmSegments')) return { rfmSegments: { asOf: '2011-12-09', totalCustomers: 1, totalRevenue: '1.00', segments: [{ segment: 'Champions', customers: 1, revenue: '1.00', revenueSharePct: 60, revenuePerCustomer: '1.00' }] } }
  return { kpis: KPIS }
}

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  useFiltersStore.getState().reset()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useLangStore.getState().setLang('id')
})

describe('Overview en', () => {
  it('judul, subjudul, dan catatan periode parsial dalam bahasa Inggris', async () => {
    mockGraphql(ok)
    renderWithLang(<Overview />, 'en')
    expect(await screen.findByRole('heading', { name: 'Revenue by Country' })).toBeInTheDocument()
    expect(screen.getByText('Top 8 countries')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Top Products' })).toBeInTheDocument()
    expect(screen.getByText('Top 8 products by revenue')).toBeInTheDocument()
    expect(screen.getByText('Customer insights, sales performance, and revenue analytics.')).toBeInTheDocument()
    expect(screen.getByTestId('partial-note')).toHaveTextContent(/Partial periods: not fully covered by the data \(2009-12-01 to 2011-12-09\)/)
    await waitFor(() => expect(screen.getByText('total 1 product')).toBeInTheDocument())
  })
  it('ganti bahasa saat berjalan memperbarui judul', async () => {
    mockGraphql(ok)
    renderWithLang(<Overview />, 'id')
    expect(await screen.findByRole('heading', { name: 'Revenue per Negara' })).toBeInTheDocument()
    act(() => useLangStore.getState().setLang('en'))
    expect(screen.getByRole('heading', { name: 'Revenue by Country' })).toBeInTheDocument()
  })
  it('ganti bahasa saat berjalan: total produk dan total peta berganti', async () => {
    mockGraphql(ok)
    renderWithLang(<Overview />, 'id')
    expect(await screen.findByText('total 1 produk')).toBeInTheDocument()
    expect(screen.getAllByText('£500K').length).toBeGreaterThan(0)
    act(() => useLangStore.getState().setLang('en'))
    expect(screen.getByText('total 1 product')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument()
  })
  it('bentuk jamak total produk: 1, 2', async () => {
    const product = (i: number) => ({ stockCode: `S${i}`, description: `P${i}`, units: 1, revenue: '10.00', sharePct: 1 })
    for (const [n, text] of [[1, 'total 1 product'], [2, 'total 2 products']] as const) {
      mockGraphql((b) => (b.query.includes('topProducts') ? { topProducts: Array.from({ length: n }, (_, i) => product(i)) } : ok(b)))
      renderWithLang(<Overview />, 'en')
      await waitFor(() => expect(screen.getByText(text)).toBeInTheDocument())
      cleanup()
    }
  })
})
