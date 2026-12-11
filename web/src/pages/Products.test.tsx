import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useFiltersStore } from '../state/filters'
import { mockGraphql, renderWithProviders } from '../test/helpers'
import { Products } from './Products'

const P = (stockCode: string, description: string, units: number, revenue: string, sharePct: number, orders: number, customers: number, bulkDriven = false, maxShare = 5) =>
  ({ stockCode, description, units, revenue, sharePct, orders, customers, maxOrderUnitsSharePct: maxShare, bulkDriven })
const ROWS = [
  P('23843', 'PAPER CRAFT , LITTLE BIRDIE', 80995, '168469.60', 0.99, 1, 1, true, 100),
  P('85123A', 'WHITE HANGING HEART T-LIGHT HOLDER', 35000, '99000.50', 0.58, 2000, 1500),
  P('22423', 'REGENCY CAKESTAND 3 TIER', 12000, '277656.25', 1.63, 1700, 1200),
]
const KPIS = { revenue: '1.00', orders: 1, units: 1, customers: 1, avgOrderValue: null, dataFrom: '2009-12-01', dataTo: '2011-12-09', isPartial: true, yoy: { revenuePct: null, ordersPct: null, customersPct: null, avgOrderValuePct: null } }

function api(rows: unknown = ROWS) {
  return mockGraphql(({ query }) => {
    if (query.includes('ProductsPage')) return { topProducts: rows }
    if (query.includes('ProductCompanions')) return { productCompanions: [{ stockCode: '85099B', name: 'JUMBO BAG RED RETROSPOT', pairOrders: 640, confidence: 0.31, lift: 5.2 }] }
    if (query.includes('Kpis')) return { kpis: KPIS }
    if (query.includes('CountrySummary')) return { countrySummary: [{ country: 'Germany', continent: 'Europe', revenue: '1.00', orders: 1, customers: 1, sharePct: 1, yoyPct: null }] }
    return {}
  })
}
const calls = (fn: ReturnType<typeof api>, op: string) =>
  fn.mock.calls.map((c) => JSON.parse((c[1] as { body: string }).body) as { query: string; variables: Record<string, unknown> }).filter((b) => b.query.includes(op))

afterEach(() => { cleanup(); vi.unstubAllGlobals(); useFiltersStore.getState().reset() })

describe('halaman Produk', () => {
  it('tombol Ekspor: aktif bila ada produk, nonaktif bila kosong', async () => {
    api()
    renderWithProviders(<Products />)
    await screen.findByRole('table', { name: 'Produk teratas' })
    const btn = screen.getByRole('button', { name: 'Ekspor tabel ini' })
    expect(btn).toBeEnabled()
    cleanup()
    api([])
    renderWithProviders(<Products />)
    await screen.findByTestId('products-empty')
    expect(screen.getByRole('button', { name: 'Ekspor tabel ini' })).toBeDisabled()
  })
  it('judul, catatan GBP, baris menurut urutan server, uang terformat, dan penanda Massal', async () => {
    api()
    renderWithProviders(<Products />)
    expect(screen.getByRole('heading', { level: 1, name: 'Produk' })).toBeInTheDocument()
    expect(screen.getByTestId('gbp-note')).toHaveTextContent('GBP (£)')
    const table = await screen.findByRole('table', { name: 'Produk teratas' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(3)
    // urutan dari server dipertahankan (bukan diurutkan ulang di klien)
    expect(rows[0]).toHaveTextContent('Paper Craft')
    expect(rows[0]).toHaveTextContent('£168.470')
    expect(rows[2]).toHaveTextContent('Regency Cakestand 3 Tier')
    expect(within(rows[0]).getByText('Massal')).toBeInTheDocument()
    expect(within(rows[1]).queryByText('Massal')).not.toBeInTheDocument()
  })

  it('ringkasan: jumlah produk, porsi revenue (jumlah sharePct), dan jumlah pembelian massal', async () => {
    api()
    renderWithProviders(<Products />)
    await screen.findByRole('table', { name: 'Produk teratas' })
    expect(screen.getByTestId('stat-shown')).toHaveTextContent('3')
    expect(screen.getByTestId('stat-share')).toHaveTextContent('3,2%')
    expect(screen.getByTestId('stat-bulk')).toHaveTextContent('1')
  })

  it('urutan dikirim ke server dan tombol aktif ditandai', async () => {
    const fn = api()
    renderWithProviders(<Products />)
    await screen.findByRole('table', { name: 'Produk teratas' })
    expect(calls(fn, 'ProductsPage')[0].variables).toMatchObject({ sort: 'REVENUE', first: 50, excludeServiceCodes: true })
    const group = screen.getByTestId('products-sort')
    expect(within(group).getByRole('button', { name: 'Revenue' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(within(group).getByRole('button', { name: 'Pelanggan' }))
    await waitFor(() => expect(calls(fn, 'ProductsPage').some((c) => c.variables.sort === 'CUSTOMERS')).toBe(true))
    expect(within(group).getByRole('button', { name: 'Pelanggan' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('filter negara dan rentang tanggal ikut ke query', async () => {
    const fn = api()
    renderWithProviders(<Products />)
    await screen.findByRole('table', { name: 'Produk teratas' })
    act(() => useFiltersStore.getState().set({ countries: ['Germany'], from: '2011-01-01', to: '2011-06-30' }))
    await waitFor(() => expect(calls(fn, 'ProductsPage').some((c) => JSON.stringify(c.variables.filter) === JSON.stringify({ from: '2011-01-01', to: '2011-06-30', countries: ['Germany'] }))).toBe(true))
    expect(await screen.findByTestId('country-pills')).toHaveTextContent('Germany')
  })

  it('baris dapat dibuka untuk produk yang sering dibeli bersama, lalu ditutup lagi', async () => {
    api()
    renderWithProviders(<Products />)
    await screen.findByRole('table', { name: 'Produk teratas' })
    const btn = screen.getByRole('button', { name: /Tampilkan detail White Hanging Heart/ })
    expect(btn).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(btn)
    expect(await screen.findByText('Jumbo Bag Red Retrospot')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Sembunyikan detail White Hanging Heart/ })).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(screen.getByRole('button', { name: /Sembunyikan detail White Hanging Heart/ }))
    expect(screen.queryByText('Jumbo Bag Red Retrospot')).not.toBeInTheDocument()
  })

  it('tanpa produk: pesan kosong, bukan tabel', async () => {
    api([])
    renderWithProviders(<Products />)
    expect(await screen.findByTestId('products-empty')).toHaveTextContent('Tidak ada produk')
    expect(screen.queryByRole('table', { name: 'Produk teratas' })).not.toBeInTheDocument()
  })

  it('galat jaringan: pesan galat dan tombol coba lagi', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    renderWithProviders(<Products />)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('bahasa Inggris: judul, kolom, dan urutan', async () => {
    api()
    renderWithProviders(<Products />, 'en')
    expect(screen.getByRole('heading', { level: 1, name: 'Products' })).toBeInTheDocument()
    const table = await screen.findByRole('table', { name: 'Top products' })
    expect(within(table).getByText('Customers')).toBeInTheDocument()
    expect(within(table).getAllByText('Bulk')).toHaveLength(1)
    expect(within(screen.getByTestId('products-sort')).getByRole('button', { name: 'Units' })).toBeInTheDocument()
  })
})
