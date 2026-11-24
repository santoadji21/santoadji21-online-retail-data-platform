import { act, cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFiltersStore } from '../state/filters'
import { KPIS, mockGraphql, renderWithProviders } from '../test/helpers'
import { Overview } from './Overview'

vi.mock('../components/TrendChartCanvas', () => ({
  default: ({ option, ariaLabel }: { option: { series: unknown[] }; ariaLabel: string }) => (
    <div data-testid="chart" aria-label={ariaLabel}>
      seri:{option.series.length}
    </div>
  ),
}))

const TREND = [
  { period: '2011-12', periodStart: '2011-12-01', periodEnd: '2011-12-31', revenue: '500.00', orders: 1, units: 1, customers: 1, lastYearRevenue: null, yoyPct: null, isPartial: true },
]
const ok = (b: { query: string }) => (b.query.includes('salesTrend') ? { salesTrend: TREND } : { kpis: KPIS })

type Call = [unknown, { body: string }]
const requests = (fn: ReturnType<typeof mockGraphql>) =>
  (fn.mock.calls as unknown as Call[]).map((c) => JSON.parse(c[1].body) as { query: string; variables: Record<string, unknown> })
const lastOf = (fn: ReturnType<typeof mockGraphql>, name: string) =>
  requests(fn).filter((r) => r.query.includes(`query ${name}`)).at(-1)!

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  useFiltersStore.getState().reset()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Overview', () => {
  it('menjelaskan arti periode parsial dan geseran 364 hari perbandingan tahun lalu', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findByTestId('chart')
    expect(
      screen.getByText(
        'Periode parsial: periode belum seluruhnya tercakup oleh data (data 2009-12-01 s/d 2011-12-09) atau terpotong filter.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Perbandingan tahun lalu memakai geseran 364 hari (kalender retail).')).toBeInTheDocument()
  })

  it('menampilkan KPI dan grafik dari API (hook sungguhan, fetch dimock)', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    expect(await screen.findByText('£17.068.582,72')).toBeInTheDocument()
    expect(await screen.findByTestId('chart')).toHaveTextContent('seri:1')
  })

  it('variabel query dibangun dari store: default tanpa filter, lalu setelah filter berubah', async () => {
    const f = mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findByTestId('chart')
    expect(lastOf(f, 'Kpis').variables).toEqual({ filter: {} })
    expect(lastOf(f, 'SalesTrend').variables).toEqual({ filter: {}, grain: 'MONTH', compareLastYear: false })

    act(() => useFiltersStore.getState().set({ from: '2010-01-01', to: '2010-06-30', countries: ['France'], grain: 'QUARTER', compareLastYear: true }))
    await waitFor(() => expect(lastOf(f, 'SalesTrend').variables.grain).toBe('QUARTER'))
    const filter = { from: '2010-01-01', to: '2010-06-30', countries: ['France'] }
    expect(lastOf(f, 'Kpis').variables).toEqual({ filter })
    expect(lastOf(f, 'SalesTrend').variables).toEqual({ filter, grain: 'QUARTER', compareLastYear: true })

    act(() => useFiltersStore.getState().set({ from: undefined, countries: [] }))
    await waitFor(() => expect(lastOf(f, 'Kpis').variables).toEqual({ filter: { to: '2010-06-30' } }))
  })

  it('bandingkan tahun lalu menambah seri LY', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findByTestId('chart')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Bandingkan tahun lalu' }))
    await waitFor(() => expect(screen.getByTestId('chart')).toHaveTextContent('seri:2'))
  })

  it('API mati: state error, dan Coba lagi benar-benar mengirim permintaan baru', async () => {
    let down = true
    const fn = vi.fn(async (_u: unknown, init?: { body?: string }) => {
      if (down) throw new TypeError('Failed to fetch')
      return new Response(JSON.stringify({ data: ok(JSON.parse(init?.body ?? '{}')) }), { status: 200, headers: { 'content-type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fn)
    renderWithProviders(<Overview />)
    const alerts = await screen.findAllByRole('alert')
    expect(alerts[0]).toHaveTextContent('Gagal memuat data')
    down = false
    const before = fn.mock.calls.length
    await userEvent.click(screen.getAllByRole('button', { name: 'Coba lagi' })[0])
    expect(await screen.findByText('£17.068.582,72')).toBeInTheDocument()
    expect(fn.mock.calls.length).toBeGreaterThan(before)
  })

  it('node status data lama selalu ada (live region) dan kosong saat tidak basi', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findByTestId('chart')
    const node = screen.getByTestId('stale-status')
    expect(node).toHaveAttribute('role', 'status')
    expect(node).toBeEmptyDOMElement()
  })

  it('tren kosong menampilkan pesan kosong', async () => {
    mockGraphql((b) => (b.query.includes('salesTrend') ? { salesTrend: [] } : { kpis: KPIS }))
    renderWithProviders(<Overview />)
    expect(await screen.findByText('Tidak ada data untuk filter ini.')).toBeInTheDocument()
  })

  it('filter tanpa baris (orders 0): KPI juga menampilkan keadaan kosong, bukan kartu nol', async () => {
    mockGraphql((b) =>
      b.query.includes('salesTrend')
        ? { salesTrend: [] }
        : { kpis: { ...KPIS, revenue: '0.00', orders: 0, units: 0, customers: 0, avgOrderValue: null, isPartial: false } },
    )
    renderWithProviders(<Overview />)
    await waitFor(() => expect(screen.getAllByText('Tidak ada data untuk filter ini.')).toHaveLength(2))
    expect(screen.queryByText('£0,00')).not.toBeInTheDocument()
    expect(screen.queryByText('tidak tersedia')).not.toBeInTheDocument()
  })

  it('data sebelumnya tetap tampil dan grafik tidak di-remount selama permintaan berikutnya tertunda', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    const chart = await screen.findByTestId('chart')
    await screen.findByText('£17.068.582,72')

    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_u: unknown, init?: { body?: string }) => {
        await gate
        return new Response(JSON.stringify({ data: ok(JSON.parse(init?.body ?? '{}')) }), { status: 200, headers: { 'content-type': 'application/json' } })
      }),
    )
    act(() => useFiltersStore.getState().set({ grain: 'QUARTER' }))
    await waitFor(() => expect(screen.getByTestId('overview-content')).toHaveAttribute('aria-busy', 'true'))
    expect(screen.getByText('£17.068.582,72')).toBeInTheDocument()
    expect(screen.getByTestId('chart')).toBe(chart)
    expect(screen.getByText(/Memuat data untuk filter baru/)).toBeInTheDocument()
    expect(screen.queryByText('Memuat data…')).not.toBeInTheDocument()
    release()
    await waitFor(() => expect(screen.getByTestId('overview-content')).toHaveAttribute('aria-busy', 'false'))
    expect(screen.getByTestId('chart')).toBe(chart)
  })

  const gated = () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_u: unknown, init?: { body?: string }) => {
        await gate
        return new Response(JSON.stringify({ data: ok(JSON.parse(init?.body ?? '{}')) }), { status: 200, headers: { 'content-type': 'application/json' } })
      }),
    )
    return release
  }

  it('ganti grain saat tertunda: label masih grain lama + penanda data lama; setelah respons label grain baru dan penanda hilang', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findByTestId('chart')
    expect(screen.getByTestId('chart').getAttribute('aria-label')).toContain('Bulanan')
    expect(screen.queryByText(/Memuat data untuk filter baru/)).not.toBeInTheDocument()

    const release = gated()
    act(() => useFiltersStore.getState().set({ grain: 'QUARTER' }))
    const cue = await screen.findByText(/Memuat data untuk filter baru/)
    expect(cue).toHaveTextContent('Memuat data untuk filter baru \u2014 angka di bawah masih untuk filter sebelumnya')
    expect(screen.getByTestId('chart').getAttribute('aria-label')).toContain('Bulanan')
    expect(screen.getByTestId('chart').getAttribute('aria-label')).not.toContain('Kuartal')

    release()
    await waitFor(() => expect(screen.getByTestId('chart').getAttribute('aria-label')).toContain('Kuartal'))
    expect(screen.queryByText(/Memuat data untuk filter baru/)).not.toBeInTheDocument()
  })

  it('toggle bandingkan tahun lalu saat tertunda tidak mengubah kolom LY tabel sampai data tiba', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findByTestId('chart')
    expect(screen.queryByRole('columnheader', { name: 'Tahun lalu' })).not.toBeInTheDocument()

    const release = gated()
    act(() => useFiltersStore.getState().set({ compareLastYear: true }))
    await screen.findByText(/Memuat data untuk filter baru/)
    expect(screen.queryByRole('columnheader', { name: 'Tahun lalu' })).not.toBeInTheDocument()
    expect(screen.getByTestId('chart')).toHaveTextContent('seri:1')

    release()
    expect(await screen.findByRole('columnheader', { name: 'Tahun lalu' })).toBeInTheDocument()
    expect(screen.getByTestId('chart')).toHaveTextContent('seri:2')
  })
})
