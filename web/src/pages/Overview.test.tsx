import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFiltersStore } from '../state/filters'
import { KPIS, mockGraphql, renderWithProviders } from '../test/helpers'
import { Overview } from './Overview'

vi.mock('../components/TrendChartCanvas', () => ({
  default: ({ option }: { option: { series: unknown[] } }) => <div data-testid="chart">seri:{option.series.length}</div>,
}))

const TREND = [
  { period: '2011-12', periodStart: '2011-12-01', periodEnd: '2011-12-31', revenue: '500.00', orders: 1, units: 1, customers: 1, lastYearRevenue: null, yoyPct: null, isPartial: true },
]

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  useFiltersStore.getState().reset()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Overview', () => {
  it('menampilkan KPI dan grafik dari API (hook sungguhan, fetch dimock)', async () => {
    const f = mockGraphql((b) => (b.query.includes('kpis') && !b.query.includes('salesTrend') ? { kpis: KPIS } : { salesTrend: TREND }))
    renderWithProviders(<Overview />)
    expect(await screen.findByText('£17.068.582,72')).toBeInTheDocument()
    expect(await screen.findByTestId('chart')).toHaveTextContent('seri:1')
    expect(f).toHaveBeenCalled()
  })
  it('bandingkan tahun lalu menambah seri LY', async () => {
    mockGraphql((b) => (b.query.includes('kpis') && !b.query.includes('salesTrend') ? { kpis: KPIS } : { salesTrend: TREND }))
    renderWithProviders(<Overview />)
    await screen.findByTestId('chart')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Bandingkan tahun lalu' }))
    await waitFor(() => expect(screen.getByTestId('chart')).toHaveTextContent('seri:2'))
  })
  it('API mati (fetch reject): state error, bukan halaman kosong, dan Coba lagi memuat ulang', async () => {
    const fn = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fn)
    renderWithProviders(<Overview />)
    const alerts = await screen.findAllByRole('alert')
    expect(alerts.length).toBeGreaterThan(0)
    expect(alerts[0]).toHaveTextContent('Gagal memuat data')
    const before = fn.mock.calls.length
    mockGraphql((b) => (b.query.includes('kpis') && !b.query.includes('salesTrend') ? { kpis: KPIS } : { salesTrend: TREND }))
    await userEvent.click(screen.getAllByRole('button', { name: 'Coba lagi' })[0])
    expect(await screen.findByText('£17.068.582,72')).toBeInTheDocument()
    expect(before).toBeGreaterThan(0)
  })
  it('hasil kosong menampilkan pesan kosong', async () => {
    mockGraphql((b) => (b.query.includes('kpis') && !b.query.includes('salesTrend') ? { kpis: KPIS } : { salesTrend: [] }))
    renderWithProviders(<Overview />)
    expect(await screen.findByText('Tidak ada data untuk filter ini.')).toBeInTheDocument()
  })
})
