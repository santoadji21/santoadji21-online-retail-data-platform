import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useFiltersStore } from '../state/filters'
import { mockGraphql, renderWithProviders } from '../test/helpers'
import { Customers } from './Customers'

const P = (periodStart: string, country: string, newCustomers: number, returningCustomers: number) => ({ periodStart, country, newCustomers, returningCustomers })
const MONTHLY = [P('2011-10-01', 'United Kingdom', 30, 100), P('2011-10-01', 'Germany', 5, 10), P('2011-11-01', 'United Kingdom', 40, 120), P('2011-12-01', 'United Kingdom', 21, 80)]
const QUARTERLY = [P('2011-10-01', 'United Kingdom', 91, 777), P('2011-07-01', 'United Kingdom', 10, 5)]
const R = (country: string, customers: number, repeatCustomers: number, repeatRatePct: number, ordersPerCustomer: number) => ({ country, customers, repeatCustomers, repeatRatePct, ordersPerCustomer })
const RETENTION = [R('United Kingdom', 5334, 3868, 72.52, 6.25), R('Germany', 107, 84, 78.5, 7.05), R('Iceland', 9, 8, 88.89, 4.0)]
const RFM = {
  asOf: '2011-12-09', totalCustomers: 100, totalRevenue: '1000.00',
  segments: [
    { segment: 'Champions', customers: 25, revenue: '600.00', revenueSharePct: 60, revenuePerCustomer: '24.00' },
    { segment: 'Lost', customers: 75, revenue: '400.00', revenueSharePct: 40, revenuePerCustomer: '5.33' },
  ],
}
const KPIS = { revenue: '1.00', orders: 1, units: 1, customers: 1, avgOrderValue: null, dataFrom: '2009-12-01', dataTo: '2011-12-09', isPartial: true, yoy: { revenuePct: null, ordersPct: null, customersPct: null, avgOrderValuePct: null } }

function api() {
  return mockGraphql(({ query, variables }) => {
    if (query.includes('NewCustomers')) return { newCustomers: variables?.grain === 'QUARTER' ? QUARTERLY : MONTHLY }
    if (query.includes('CountryRetention')) return { countryRetention: RETENTION }
    if (query.includes('RfmSegments')) return { rfmSegments: RFM }
    if (query.includes('Kpis')) return { kpis: KPIS }
    if (query.includes('CountrySummary')) return { countrySummary: [{ country: 'Germany', continent: 'Europe', revenue: '1.00', orders: 1, customers: 1, sharePct: 1, yoyPct: null }] }
    return {}
  })
}
const calls = (fn: ReturnType<typeof api>, op: string) =>
  fn.mock.calls.map((c) => JSON.parse((c[1] as { body: string }).body) as { query: string; variables: Record<string, unknown> }).filter((b) => b.query.includes(op))
const page = (lang: 'id' | 'en' = 'id') => renderWithProviders(<MemoryRouter><Customers /></MemoryRouter>, lang)

afterEach(() => { cleanup(); vi.unstubAllGlobals(); useFiltersStore.getState().reset() })

describe('halaman Pelanggan', () => {
  it('tombol Export ada di bagian pelanggan baru dan bagian retensi', async () => {
    api()
    page()
    await screen.findByTestId('acq-table')
    const acq = within(screen.getByTestId('acq-section')).getByRole('button', { name: 'Export tabel ini' })
    await waitFor(() => expect(acq).toBeEnabled())
    const ret = await screen.findByTestId('ret-section')
    await waitFor(() => expect(within(ret).getByRole('button', { name: 'Export tabel ini' })).toBeEnabled())
  })
  it('judul, catatan, dan total pelanggan baru dijumlahkan lintas periode dan negara (bukan returning)', async () => {
    api()
    page()
    expect(screen.getByRole('heading', { level: 1, name: 'Pelanggan' })).toBeInTheDocument()
    await screen.findByTestId('acq-table')
    // 30 + 5 + 40 + 21 = 96
    expect(screen.getByTestId('stat-total-new')).toHaveTextContent('96')
    expect(screen.getByTestId('stat-peak')).toHaveTextContent('2011-11')
    expect(screen.getByTestId('stat-peak')).toHaveTextContent('40 pelanggan baru')
    expect(screen.getByTestId('stat-periods')).toHaveTextContent('3')
  })

  it('baris periode: negara dijumlahkan per periode, returning tidak dijumlahkan antar baris, periode parsial ditandai', async () => {
    api()
    page()
    const table = await screen.findByTestId('acq-table')
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('2011-10')
    expect(rows[0]).toHaveTextContent('35') // baru 30 + 5
    expect(rows[0]).toHaveTextContent('110') // returning 100 + 10 (periode sama, negara berbeda)
    expect(within(rows[0]).queryByText('parsial')).not.toBeInTheDocument()
    expect(within(rows[2]).getByText('parsial')).toBeInTheDocument()
    // tidak ada total returning di mana pun (310 = 110+120+80 tidak boleh muncul)
    expect(screen.queryByText('310')).not.toBeInTheDocument()
    expect(screen.getByTestId('acq-notes')).toHaveTextContent('tidak dijumlahkan antar periode atau antar grain')
  })

  it('grain Kuartal dikirim ke API dan label kuartal tampil', async () => {
    const fn = api()
    page()
    await screen.findByTestId('acq-table')
    expect(calls(fn, 'NewCustomers')[0].variables).toMatchObject({ grain: 'MONTH' })
    await userEvent.click(within(screen.getByTestId('acq-grain')).getByRole('button', { name: 'Kuartal' }))
    await waitFor(() => expect(calls(fn, 'NewCustomers').some((c) => c.variables.grain === 'QUARTER')).toBe(true))
    const table = await screen.findByTestId('acq-table')
    await waitFor(() => expect(within(table).getByText('2011 K3')).toBeInTheDocument())
    expect(within(table).getByText('2011 K4')).toBeInTheDocument()
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('2011 K3')
    expect(screen.getByTestId('stat-total-new')).toHaveTextContent('101')
  })

  it('tab penyaring berisi hitungan dan menyaring periode lengkap/parsial; kolom aktif = baru + returning per baris', async () => {
    api()
    page()
    const table = await screen.findByTestId('acq-table')
    const filter = screen.getByTestId('acq-filter')
    expect(within(filter).getByRole('button', { name: /Semua\s*3/ })).toHaveAttribute('aria-pressed', 'true')
    expect(within(filter).getByRole('button', { name: /Lengkap\s*2/ })).toBeInTheDocument()
    expect(within(filter).getByRole('button', { name: /Parsial\s*1/ })).toBeInTheDocument()
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('145') // aktif 2011-10 = 35 + 110
    await userEvent.click(within(filter).getByRole('button', { name: /Parsial/ }))
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveAttribute('data-partial')
    await userEvent.click(within(filter).getByRole('button', { name: /Lengkap/ }))
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(2)
  })

  it('pencarian menyaring periode menurut label; tanpa hasil menampilkan pesan', async () => {
    api()
    page()
    const table = await screen.findByTestId('acq-table')
    await userEvent.type(screen.getByTestId('acq-search'), '2011-11')
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(1)
    await userEvent.clear(screen.getByTestId('acq-search'))
    await userEvent.type(screen.getByTestId('acq-search'), '1999')
    expect(within(table).getAllByRole('row')).toHaveLength(1)
    expect(screen.getByTestId('acq-nomatch')).toHaveTextContent('Tidak ada periode yang cocok')
  })

  it('strip ringkasan memuat garis tren dari deret pelanggan baru', async () => {
    api()
    page()
    await screen.findByTestId('acq-table')
    expect(within(screen.getByTestId('stat-total-new')).getByTestId('acq-spark')).toBeInTheDocument()
    expect(screen.getByTestId('stat-peak').querySelector('svg')).toBeNull()
  })

  it('filter tanggal dan negara ikut ke query', async () => {
    const fn = api()
    page()
    await screen.findByTestId('acq-table')
    act(() => useFiltersStore.getState().set({ countries: ['Germany'], from: '2011-01-01', to: '2011-06-30' }))
    await waitFor(() => expect(calls(fn, 'NewCustomers').some((c) => JSON.stringify(c.variables.filter) === JSON.stringify({ from: '2011-01-01', to: '2011-06-30', countries: ['Germany'] }))).toBe(true))
    expect(await screen.findByTestId('country-pills')).toHaveTextContent('Germany')
  })

  it('retensi: urutan awal menurut pelanggan, urut ulang di klien, tanda data tipis, catatan sensor kanan', async () => {
    api()
    page()
    const sec = await screen.findByTestId('ret-section')
    const order = () => within(sec).getAllByRole('row').slice(1).map((r) => r.getAttribute('data-country'))
    expect(order()).toEqual(['United Kingdom', 'Germany', 'Iceland'])
    const uk = sec.querySelector('[data-country="United Kingdom"]') as HTMLElement
    expect(uk).toHaveTextContent('5.334')
    expect(uk).toHaveTextContent('72,5%')
    expect(uk).toHaveTextContent('6,3')
    // data tipis hanya untuk Iceland (9 < 10)
    expect(sec.querySelectorAll('[data-thin]')).toHaveLength(1)
    expect(sec.querySelector('[data-country="Iceland"] [data-thin]')).toHaveTextContent('Data tipis')
    await userEvent.click(sec.querySelector('[data-sort="repeatRatePct"]') as HTMLElement) // desc
    expect(order()).toEqual(['Iceland', 'Germany', 'United Kingdom'])
    await userEvent.click(sec.querySelector('[data-sort="repeatRatePct"]') as HTMLElement) // asc
    expect(order()).toEqual(['United Kingdom', 'Germany', 'Iceland'])
    await userEvent.click(sec.querySelector('[data-sort="country"]') as HTMLElement) // asc
    expect(order()).toEqual(['Germany', 'Iceland', 'United Kingdom'])
    expect(screen.getByTestId('ret-censored')).toHaveTextContent('tersensor di kanan')
    expect(screen.getByTestId('ret-censored')).toHaveTextContent('2011-12-09')
  })

  it('segmen RFM: jumlah, porsi pelanggan, catatan statis, dan tautan ke Overview', async () => {
    api()
    page()
    const sec = await screen.findByTestId('rfm-section')
    const champ = sec.querySelector('[data-segment="Champions"]') as HTMLElement
    expect(champ).toHaveTextContent('25')
    expect(champ).toHaveTextContent('25,0%')
    expect(champ).toHaveTextContent('60,0%')
    expect(screen.getByTestId('rfm-static-note')).toHaveTextContent('tidak mengikuti filter')
    expect(screen.getByTestId('rfm-total')).toHaveTextContent('100 pelanggan')
    expect(screen.getByTestId('rfm-link')).toHaveAttribute('href', '/')
  })

  it('bahasa Inggris dan tanpa Customer ID', async () => {
    api()
    page('en')
    expect(screen.getByRole('heading', { level: 1, name: 'Customers' })).toBeInTheDocument()
    await screen.findByTestId('acq-table')
    expect(screen.getByRole('heading', { name: 'New and returning customers' })).toBeInTheDocument()
    expect(screen.getByTestId('acq-grain')).toHaveTextContent('Monthly')
    expect(screen.getByTestId('stat-peak')).toHaveTextContent('40 new customers')
    expect(await screen.findByTestId('ret-censored')).toHaveTextContent('right-censored')
    expect(screen.getByTestId('rfm-static-note')).toHaveTextContent('Static')
    expect(screen.getByTestId('customers-note')).toHaveTextContent('No Customer ID')
    const sec = screen.getByTestId('ret-section')
    expect(sec.querySelector('[data-country="United Kingdom"]')).toHaveTextContent('72.5%')
  })

  it('jendela kosong menampilkan pesan kosong', async () => {
    mockGraphql(({ query }) => {
      if (query.includes('NewCustomers')) return { newCustomers: [] }
      if (query.includes('CountryRetention')) return { countryRetention: [] }
      if (query.includes('RfmSegments')) return { rfmSegments: { ...RFM, segments: [], totalCustomers: 0 } }
      if (query.includes('Kpis')) return { kpis: KPIS }
      return { countrySummary: [] }
    })
    page()
    expect(await screen.findByTestId('acq-empty')).toBeInTheDocument()
    expect(await screen.findByTestId('ret-empty')).toBeInTheDocument()
    expect(await screen.findByTestId('rfm-empty')).toBeInTheDocument()
  })
})
