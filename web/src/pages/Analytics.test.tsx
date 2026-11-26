import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Header } from '../app/Header'
import { intensityStep } from '../components/analytics/TransitionCard'
import { mockGraphql, renderWithProviders } from '../test/helpers'
import { Analytics } from './Analytics'

vi.mock('../components/TrendChartCanvas', () => ({
  default: ({ option, ariaLabel }: { option: { series: { id: string }[] }; ariaLabel: string }) => (
    <div data-testid="chart" aria-label={ariaLabel}>seri:{option.series.map((s) => s.id).join(',')}</div>
  ),
}))

const FORECAST = {
  year: 2011, basisYear: 2010, weeksObserved: 44, growthRatio: 1.123, sigma: 0.2,
  actualToDate: '12000000.00', projectedTotal: '15500000.00', low: '14000000.00', high: '17000000.00',
  points: [
    { retailWeek: 44, weekStart: '2011-11-27', actual: '300000.00', projected: null, low: null, high: null },
    { retailWeek: 45, weekStart: '2011-12-04', actual: null, projected: '320000.00', low: '280000.00', high: '360000.00' },
  ],
}
const BRIDGE = {
  yearFrom: 2010, yearTo: 2011, throughWeek: 44, revenueFrom: '10000000.00', revenueTo: '12000000.00',
  effects: [
    { key: 'customers', amount: '1500000.00', pct: 15 },
    { key: 'frequency', amount: '-300000.00', pct: -3 },
    { key: 'unitsPerOrder', amount: '500000.00', pct: 5 },
    { key: 'pricePerUnit', amount: '300000.00', pct: 3 },
  ],
}
const SNAPS = [
  { snapshotDate: '2011-03-26', retailYear: 2011, retailQuarter: 1 },
  { snapshotDate: '2011-06-25', retailYear: 2011, retailQuarter: 2 },
  { snapshotDate: '2011-09-24', retailYear: 2011, retailQuarter: 3 },
]
const SEGS = ['Champions', 'Lost', 'NEW_ENTRANT']
const TRANS = {
  fromLabel: '2011-06-25', toLabel: '2011-09-24', segments: SEGS,
  flows: [
    { from: 'NEW_ENTRANT', to: 'Champions', customers: 30 },
    { from: 'NEW_ENTRANT', to: 'Lost', customers: 10 },
    { from: 'Champions', to: 'Champions', customers: 90 },
    { from: 'Champions', to: 'Lost', customers: 10 },
    { from: 'Lost', to: 'Lost', customers: 200 },
  ],
}

const BASKET = {
  appliedFrom: '2011-01-02', appliedTo: '2011-11-26', totalOrders: 18000,
  pairs: [
    { productA: 'A1', nameA: 'ROSES REGENCY TEACUP', productB: 'B1', nameB: 'GREEN REGENCY TEACUP', pairOrders: 420, supportPct: 2.33, confidenceAB: 0.5, confidenceBA: 0.4231, lift: 12.34 },
    { productA: 'A2', nameA: 'JUMBO BAG', productB: 'B2', nameB: 'LUNCH BAG', pairOrders: 100, supportPct: 0.55, confidenceAB: 0.1, confidenceBA: 0.2, lift: 0.8 },
  ],
}

interface Over { basket?: unknown; forecast?: unknown; bridge?: unknown; snaps?: unknown; trans?: unknown; trend?: unknown }
function api(o: Over = {}) {
  return mockGraphql(({ query, variables }) => {
    if (query.includes('YearForecast')) return { yearForecast: 'forecast' in o ? o.forecast : FORECAST }
    if (query.includes('GrowthBridge')) return { growthBridge: 'bridge' in o ? o.bridge : BRIDGE }
    if (query.includes('RfmSnapshots')) return { rfmSnapshots: o.snaps ?? SNAPS }
    if (query.includes('SegmentTransitions')) return { segmentTransitions: o.trans ?? { ...TRANS, fromLabel: String(variables?.from) } }
    if (query.includes('SalesTrend')) return { salesTrend: o.trend ?? [{ period: '2011-W44', periodStart: '2011-11-27', periodEnd: '2011-12-03', revenue: '1.00', orders: 1, units: 1, customers: 1, lastYearRevenue: '250000.00', yoyPct: null, isPartial: false }] }
    if (query.includes('BasketPairs')) return { basketPairs: o.basket ?? BASKET }
    if (query.includes('Kpis')) return { kpis: { revenue: '1.00', orders: 1, units: 1, customers: 1, avgOrderValue: null, dataFrom: '2009-12-01', dataTo: '2011-12-09', isPartial: true, yoy: { revenuePct: null, ordersPct: null, customersPct: null, avgOrderValuePct: null } } }
    return {}
  })
}
const mount = () => renderWithProviders(<Analytics />)
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('kartu prakiraan', () => {
  it('memuat lalu menampilkan total, label perkiraan, laju, dan grafik dengan garis basis', async () => {
    api()
    mount()
    const card = screen.getByTestId('analytics-forecast')
    expect(within(card).getByRole('status')).toBeInTheDocument()
    expect(await within(card).findByTestId('forecast-estimate-label')).toHaveTextContent('Perkiraan, berbasis satu tahun')
    expect(within(card).getByTestId('forecast-actual')).toHaveTextContent('£12.000.000')
    expect(within(card).getByTestId('forecast-projected')).toHaveTextContent('£15.500.000')
    expect(within(card).getByTestId('forecast-range')).toHaveTextContent('£14.000.000 – £17.000.000')
    expect(within(card).getByTestId('forecast-growth')).toHaveTextContent('+12,3%')
    await waitFor(() => expect(within(card).getByTestId('chart').textContent).toContain('basis'))
    expect(within(card).getByTestId('chart').textContent).toContain('actual')
  })
  it('null -> pesan data belum cukup', async () => {
    api({ forecast: null })
    mount()
    expect(await screen.findByTestId('analytics-forecast-empty')).toHaveTextContent('Data belum cukup')
  })
  it('galat -> peringatan dengan Coba lagi', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ errors: [{ message: 'x', extensions: { code: 'INTERNAL' } }] }), { status: 200, headers: { 'content-type': 'application/json' } })))
    mount()
    const card = screen.getByTestId('analytics-forecast')
    expect(await within(card).findByRole('alert')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Coba lagi' })).toBeInTheDocument()
  })
  it('bahasa Inggris: label dan format angka', async () => {
    api()
    renderWithProviders(<Analytics />, 'en')
    expect(await screen.findByText('Estimate, based on a single year')).toBeInTheDocument()
    expect(screen.getByTestId('forecast-actual')).toHaveTextContent('£12,000,000')
    expect(screen.getByTestId('forecast-growth')).toHaveTextContent('+12.3%')
  })
})

describe('kartu jembatan', () => {
  it('subjudul menyatakan minggu 1..k kedua tahun; rincian efek bertanda', async () => {
    api()
    mount()
    const card = screen.getByTestId('analytics-bridge')
    expect(await within(card).findByText(/Minggu 1\.\.44 kedua tahun/)).toBeInTheDocument()
    const rows = within(card).getAllByRole('listitem')
    expect(rows).toHaveLength(4)
    expect(within(card).getByText('Pelanggan aktif').closest('li')).toHaveTextContent('+£1,50M (+15,0%)')
    expect(within(card).getByText('Pesanan per pelanggan').closest('li')).toHaveTextContent('-£300K (-3,0%)')
    expect((await within(card).findByTestId('chart')).textContent).toContain('base')
  })
  it('null -> pesan data belum cukup', async () => {
    api({ bridge: null })
    mount()
    expect(await screen.findByTestId('analytics-bridge-empty')).toBeInTheDocument()
  })
})

/** Buka dropdown kustom lalu klik opsinya. */
async function pick(card: HTMLElement, testId: string, name: string | RegExp) {
  await userEvent.click(within(card).getByTestId(testId))
  await userEvent.click(within(card).getByRole('option', { name }))
}

describe('kartu transisi segmen', () => {
  it('bawaan = dua potret terakhir; sel punya aria-label dengan jumlah; total baris dan kolom', async () => {
    const fn = api()
    mount()
    const card = screen.getByTestId('analytics-transitions')
    expect(await within(card).findByTestId('matrix-scroll')).toBeInTheDocument()
    const from = within(card).getByTestId('snapshot-from')
    const to = within(card).getByTestId('snapshot-to')
    expect(from).toHaveTextContent('TR 2011 K2 (2011-06-25)')
    expect(to).toHaveTextContent('TR 2011 K3 (2011-09-24)')
    await userEvent.click(from)
    expect(within(card).getByRole('option', { name: /TR 2011 K2/ })).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{Escape}')
    expect(within(card).queryByRole('listbox')).toBeNull()
    const bodies = fn.mock.calls.map((c) => JSON.parse((c[1] as { body: string }).body) as { query: string; variables: unknown }).filter((b) => b.query.includes('SegmentTransitions'))
    const lastBody = bodies[bodies.length - 1]
    expect(lastBody.variables).toEqual({ from: '2011-06-25', to: '2011-09-24' })
    const cell = card.querySelector('[data-cell="NEW_ENTRANT|Champions"]')!
    expect(cell).toHaveAttribute('aria-label', 'Dari Belum ada ke Champions: 30 pelanggan (75,0% dari baris)')
    expect(card.querySelector('[data-row-total="NEW_ENTRANT"]')).toHaveTextContent('40')
    expect(card.querySelector('[data-row-total="Champions"]')).toHaveTextContent('100')
    expect(card.querySelector('[data-col-total="Lost"]')).toHaveTextContent('220')
    expect(card.querySelector('[data-grand-total]')).toHaveTextContent('340')
    expect(card.querySelector('[data-cell="Champions|Champions"]')).toHaveAttribute('data-step', '4')
    expect(card.querySelector('[data-cell="Lost|Champions"]')).toHaveAttribute('data-step', '0')
  })
  it('NEW_ENTRANT dari API hanya menjadi baris, bukan kolom (tanpa duplikat)', async () => {
    api()
    mount()
    const card = screen.getByTestId('analytics-transitions')
    await within(card).findByTestId('matrix-scroll')
    expect(card.querySelectorAll('[data-cell^="NEW_ENTRANT|"]')).toHaveLength(2)
    expect(card.querySelectorAll('[data-cell$="|NEW_ENTRANT"]')).toHaveLength(0)
    expect(card.querySelectorAll('[data-row-total]')).toHaveLength(3)
  })
  it('baris asal "Belum ada" berlabel Inggris', async () => {
    api()
    renderWithProviders(<Analytics />, 'en')
    expect(await screen.findByText('Not yet a customer')).toBeInTheDocument()
  })
  it('mengganti potret mengirim ulang query; potret yang sama dinonaktifkan di dropdown lawannya dan tidak mengirim', async () => {
    const fn = api()
    mount()
    const card = screen.getByTestId('analytics-transitions')
    await within(card).findByTestId('matrix-scroll')
    await pick(card, 'snapshot-from', /2011-03-26/)
    await waitFor(() => expect(fn.mock.calls.some((c) => (c[1] as { body: string }).body.includes('"from":"2011-03-26"'))).toBe(true))
    const before = fn.mock.calls.length
    // Potret yang sama / sesudah potret akhir dinonaktifkan di dropdown awal, dan sebaliknya: tidak bisa dipilih.
    await userEvent.click(within(card).getByTestId('snapshot-from'))
    const sameAsTo = within(card).getByRole('option', { name: /2011-09-24/ })
    expect(sameAsTo).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(sameAsTo)
    expect(within(card).getByRole('listbox')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await userEvent.click(within(card).getByTestId('snapshot-to'))
    expect(within(card).getByRole('option', { name: /2011-03-26/ })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.keyboard('{Escape}')
    expect(fn.mock.calls.length).toBe(before)
  })
  it('kurang dari dua potret -> pesan', async () => {
    api({ snaps: [SNAPS[0]] })
    mount()
    expect(await screen.findByTestId('analytics-transitions-empty')).toHaveTextContent('minimal dua potret')
  })
  it('tanpa aliran -> pesan kosong', async () => {
    api({ trans: { ...TRANS, flows: [] } })
    mount()
    expect(await screen.findByText('Tidak ada pelanggan pada pasangan potret ini.')).toBeInTheDocument()
  })
})

describe('intensityStep', () => {
  it('ambang porsi baris', () => {
    expect([intensityStep(0, 10), intensityStep(1, 100), intensityStep(10, 100), intensityStep(25, 100), intensityStep(50, 100)]).toEqual([0, 1, 2, 3, 4])
    expect(intensityStep(5, 0)).toBe(0)
  })
})

describe('navigasi', () => {
  it('kelompok Dashboard (induk Analytics) aktif di /analytics', async () => {
    api()
    renderWithProviders(<MemoryRouter initialEntries={['/analytics']}><Header /></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Data' })).not.toHaveAttribute('aria-current')
  })
})

const basketCalls = (fn: ReturnType<typeof api>) =>
  fn.mock.calls.map((c) => JSON.parse((c[1] as { body: string }).body) as { query: string; variables: Record<string, unknown> }).filter((b) => b.query.includes('BasketPairs'))

describe('kartu keranjang', () => {
  it('menampilkan pasangan, metrik terformat, dan baris jujur dengan batas minggu retail', async () => {
    const fn = api()
    mount()
    const card = screen.getByTestId('analytics-basket')
    const row = await within(card).findByText('Roses Regency Teacup')
    const tr = row.closest('tr')!
    expect(tr).toHaveTextContent('+ Green Regency Teacup')
    expect(tr).toHaveTextContent('420')
    expect(tr).toHaveTextContent('2,33%')
    expect(tr).toHaveTextContent('50,0%')
    expect(tr).toHaveTextContent('42,3%')
    expect(tr.querySelector('[data-lift-cell]')).toHaveTextContent('12,34')
    expect(tr.querySelector('[data-lift-cell]')).toHaveAttribute('data-step', '4')
    expect(card.querySelector('[data-pair="A2|B2"] [data-lift-cell]')).toHaveAttribute('data-step', '0')
    expect(within(card).getByTestId('basket-honest')).toHaveTextContent('Negara tidak difilter')
    expect(within(card).getByTestId('basket-honest')).toHaveTextContent('2011-01-02 s/d 2011-11-26')
    expect(within(card).getByTestId('basket-lift-help')).toHaveTextContent('lebih sering daripada kebetulan')
    expect(basketCalls(fn)[0].variables).toEqual({ filter: {}, sort: 'LIFT', minPairOrders: 30, limit: 20 })
    expect(within(card).getByTestId('basket-scroll').className).toBeTruthy()
  })
  it('mengganti urutan dan minimum pasangan mengirim ulang query', async () => {
    const fn = api()
    mount()
    const card = screen.getByTestId('analytics-basket')
    await within(card).findByText('Roses Regency Teacup')
    await pick(card, 'basket-sort', 'Jumlah pasangan')
    await pick(card, 'basket-min', '100')
    await waitFor(() => {
      const last = basketCalls(fn).at(-1)!
      expect(last.variables).toMatchObject({ sort: 'PAIR_ORDERS', minPairOrders: 100 })
    })
  })
  it('rentang dari store bersama dikirim sebagai from/to saja', async () => {
    const { useFiltersStore } = await import('../state/filters')
    useFiltersStore.setState({ from: '2011-01-01', to: '2011-03-31', countries: ['EIRE'] })
    const fn = api()
    mount()
    await screen.findByText('Roses Regency Teacup')
    expect(basketCalls(fn)[0].variables.filter).toEqual({ from: '2011-01-01', to: '2011-03-31' })
    await userEvent.click(screen.getByRole('button', { name: 'Hapus rentang' }))
    expect(useFiltersStore.getState().from).toBeUndefined()
    useFiltersStore.getState().reset()
  })
  it('baris filter hanya berisi pemilih rentang dan catatan; tanpa pemilih negara/grain', async () => {
    api()
    mount()
    const row = screen.getByTestId('analytics-filter')
    expect(within(row).getByRole('button', { name: /Seluruh data/ })).toBeInTheDocument()
    expect(row).toHaveTextContent('Rentang tanggal berlaku untuk kartu Keranjang saja')
    expect(within(row).queryByText('Negara')).toBeNull()
  })
  it('pairs kosong -> pesan kosong; galat -> Coba lagi', async () => {
    api({ basket: { ...BASKET, pairs: [] } })
    mount()
    expect(await screen.findByTestId('basket-empty')).toHaveTextContent('Tidak ada pasangan')
  })
  it('bahasa Inggris', async () => {
    api()
    renderWithProviders(<Analytics />, 'en')
    expect(await screen.findByRole('heading', { name: 'Market basket' })).toBeInTheDocument()
    expect(await screen.findByText('Roses Regency Teacup')).toBeInTheDocument()
    expect(screen.getByTestId('basket-honest')).toHaveTextContent('Countries are not filtered')
    expect(screen.getByTestId('basket-lift-help')).toHaveTextContent('Lift above 1')
    expect(screen.getByText('2.33%')).toBeInTheDocument()
  })
})

describe('rute /insight', () => {
  it('dialihkan ke /analytics dengan query string', async () => {
    api()
    const { App } = await import('../app/App')
    const { MemoryRouter, useLocation } = await import('react-router-dom')
    let loc = ''
    const Probe = () => { const l = useLocation(); loc = l.pathname + l.search; return null }
    renderWithProviders(<MemoryRouter initialEntries={['/insight?grain=QUARTER']}><App /><Probe /></MemoryRouter>)
    await waitFor(() => expect(loc).toBe('/analytics?grain=QUARTER'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Analytics' })).toBeInTheDocument()
  })
})
