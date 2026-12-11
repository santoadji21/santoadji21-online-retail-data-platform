import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useFiltersStore } from '../state/filters'
import { mockGraphql, renderWithProviders } from '../test/helpers'
import { Countries } from './Countries'

vi.mock('../components/TrendChartCanvas', () => ({
  default: ({ ariaLabel }: { ariaLabel: string }) => <div data-testid="chart" aria-label={ariaLabel} />,
}))

const C = (country: string, continent: string, revenue: string, orders: number, customers: number, sharePct: number, yoyPct: number | null) => ({ country, continent, revenue, orders, customers, sharePct, yoyPct })
const SUMMARY = [
  C('United Kingdom', 'Europe', '9000.00', 900, 300, 80, 4),
  C('Germany', 'Europe', '1000.00', 100, 30, 9, 25),
  C('France', 'Europe', '800.00', 90, 28, 7, -12),
  C('Spain', 'Europe', '500.00', 40, 20, 4, 2),
  C('Japan', 'Asia', '300.00', 20, 14, 3, null),
  C('Australia', 'Oceania', '250.00', 25, 12, 2, 8),
  C('Brazil', 'South America', '60.00', 3, 1, 0.5, null),
]
const KPIS = { revenue: '1.00', orders: 1, units: 1, customers: 1, avgOrderValue: null, dataFrom: '2009-12-01', dataTo: '2011-12-09', isPartial: true, yoy: { revenuePct: null, ordersPct: null, customersPct: null, avgOrderValuePct: null } }

function api(summary: unknown = SUMMARY) {
  return mockGraphql(({ query }) => {
    if (query.includes('CountrySummary')) return { countrySummary: summary }
    if (query.includes('Kpis')) return { kpis: KPIS }
    if (query.includes('SalesTrend')) return { salesTrend: [] }
    if (query.includes('TopProducts')) return { topProducts: [] }
    return {}
  })
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); useFiltersStore.getState().reset() })

describe('halaman Negara', () => {
  it('tombol Export ada di kartu tabel perbandingan dan aktif bila ada negara', async () => {
    api()
    renderWithProviders(<Countries />)
    const card = await screen.findByTestId('countries-table')
    await waitFor(() => expect(within(card).getByRole('button', { name: 'Export tabel ini' })).toBeEnabled())
  })
  it('judul, catatan GBP, dan sorotan: konsentrasi UK dan data tipis', async () => {
    api()
    renderWithProviders(<Countries />)
    expect(screen.getByRole('heading', { level: 1, name: 'Portofolio negara' })).toBeInTheDocument()
    expect(screen.getByTestId('gbp-note')).toHaveTextContent('GBP (£)')
    expect(await screen.findByTestId('hl-conc')).toHaveTextContent('80,0%')
    expect(screen.getByTestId('hl-best')).toHaveTextContent('Germany +25,0%')
    expect(screen.getByTestId('hl-worst')).toHaveTextContent('France -12,0%')
    expect(screen.getByTestId('hl-thin')).toHaveTextContent('1 dari 7 negara')
  })
  it('ringkasan benua: Tanpa UK menghitung ulang porsi', async () => {
    api()
    renderWithProviders(<Countries />)
    const card = await screen.findByTestId('countries-continents')
    await within(card).findByText('Eropa')
    expect(card.querySelector('[data-continent="Europe"]')).toHaveTextContent('94,9%')
    await userEvent.click(within(card).getByRole('button', { name: 'Tanpa UK' }))
    expect(card.querySelector('[data-continent="Europe"]')).toHaveTextContent('79,0%')
    expect(card.querySelector('[data-continent="Europe"]')).not.toHaveTextContent('94,9%')
  })
  it('klaster: meta, anggota, dan negara data tipis tidak diklasterkan', async () => {
    api()
    renderWithProviders(<Countries />)
    const card = await screen.findByTestId('countries-clusters')
    expect(await within(card).findByTestId('clusters-meta')).toHaveTextContent(/klaster, silhouette/)
    expect(within(card).getByTestId('clusters-excluded')).toHaveTextContent('Brazil')
    expect(card.querySelectorAll('[data-cluster]').length).toBeGreaterThanOrEqual(2)
  })
  it('tabel: urut default revenue turun, klik judul mengubah urutan, filter benua', async () => {
    api()
    renderWithProviders(<Countries />)
    const card = await screen.findByTestId('countries-table')
    await within(card).findByText('Germany')
    const order = () => Array.from(card.querySelectorAll('tbody tr')).map((r) => r.getAttribute('data-country'))
    expect(order()[0]).toBe('United Kingdom')
    await userEvent.click(card.querySelector('[data-sort="yoyPct"]')!)
    expect(order()[0]).toBe('Germany')
    await userEvent.click(within(card).getByRole('button', { name: 'Asia' }))
    expect(order()).toEqual(['Japan'])
    expect(card.querySelector('[data-country="Brazil"]')).toBeNull()
  })
  it('baris data tipis diberi penanda; YoY kosong tampil strip', async () => {
    api()
    renderWithProviders(<Countries />)
    const card = await screen.findByTestId('countries-table')
    const row = await within(card).findByText('Brazil')
    expect(row.closest('tr')).toHaveTextContent('Data tipis')
    expect(card.querySelector('[data-country="Japan"]')).toHaveTextContent('–')
  })
  it('profil: bawaan negara teratas; memilih baris mengganti profil', async () => {
    const fn = api()
    renderWithProviders(<Countries />)
    const profile = await screen.findByTestId('countries-profile')
    expect(await within(profile).findByTestId('profile-head')).toHaveTextContent('United Kingdom')
    expect(within(profile).getByTestId('profile-default')).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: /Germany/ }))
    expect(await within(profile).findByText('Germany', { selector: 'p' })).toBeInTheDocument()
    expect(useFiltersStore.getState().countries).toEqual(['Germany'])
    const kpiCalls = fn.mock.calls.map((c) => JSON.parse((c[1] as { body: string }).body) as { query: string; variables: { filter?: { countries?: string[] } } }).filter((b) => b.query.includes('Kpis'))
    expect(kpiCalls.some((b) => b.variables.filter?.countries?.[0] === 'Germany')).toBe(true)
    expect(within(profile).getByText(/RFM belum tersedia per negara|Segmen RFM belum tersedia/)).toBeInTheDocument()
  })
  it('filter Negara ada di kartu Profil, memakai menu yang sama dengan Overview; tabel menyorot, profil mengikuti', async () => {
    api()
    renderWithProviders(<Countries />)
    const profile = await screen.findByTestId('countries-profile')
    expect(screen.getByTestId('countries-filter')).not.toHaveTextContent('Semua')
    await userEvent.click(within(await screen.findByTestId('countries-profile-toolbar')).getByRole('button', { name: /Negara/ }))
    await userEvent.click(await screen.findByRole('checkbox', { name: /Germany/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: /France/ }))
    const table = screen.getByTestId('countries-table')
    // Tabel tidak disaring (seperti daftar negara Overview): baris terpilih hanya disorot.
    expect(table.querySelectorAll('tbody tr').length).toBe(7)
    expect(Array.from(table.querySelectorAll('tr[data-selected]')).map((r) => r.getAttribute('data-country')).sort()).toEqual(['France', 'Germany', 'United Kingdom'])
    expect(await within(profile).findByTestId('profile-head')).toHaveTextContent('3 negara terpilih')
    expect(screen.queryByTestId('profile-default')).toBeNull()
  })
  it('bagan aliran: tiga tahun retail, legenda, dan tombol Tanpa UK / Per benua', async () => {
    api()
    renderWithProviders(<Countries />)
    const card = await screen.findByTestId('countries-flow')
    await within(card).findByTestId('flow-legend')
    expect(Array.from(card.querySelectorAll('[data-period]')).map((g) => g.getAttribute('data-period'))).toEqual(['2009', '2010', '2011'])
    expect(card.querySelector('[data-seg="United Kingdom"]')).not.toBeNull()
    expect(card.querySelectorAll('[data-ribbon]').length).toBeGreaterThan(0)
    await userEvent.click(within(card).getByRole('button', { name: 'Tanpa UK' }))
    expect(card.querySelector('[data-seg="United Kingdom"]')).toBeNull()
    await userEvent.click(within(card).getByRole('button', { name: 'Per benua' }))
    expect(card.querySelector('[data-seg="Europe"]')).not.toBeNull()
  })
  it('kosong -> pesan data belum cukup; bahasa Inggris', async () => {
    api([])
    renderWithProviders(<Countries />, 'en')
    expect(await screen.findByRole('heading', { level: 1, name: 'Country portfolio' })).toBeInTheDocument()
    expect(await screen.findByTestId('countries-highlights-wrap-empty')).toBeInTheDocument()
  })
})
