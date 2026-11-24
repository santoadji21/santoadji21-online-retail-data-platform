import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Header } from '../app/Header'
import { intensityStep } from '../components/insight/TransitionCard'
import { mockGraphql, renderWithProviders } from '../test/helpers'
import { Insight } from './Insight'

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

interface Over { forecast?: unknown; bridge?: unknown; snaps?: unknown; trans?: unknown; trend?: unknown }
function api(o: Over = {}) {
  return mockGraphql(({ query, variables }) => {
    if (query.includes('YearForecast')) return { yearForecast: 'forecast' in o ? o.forecast : FORECAST }
    if (query.includes('GrowthBridge')) return { growthBridge: 'bridge' in o ? o.bridge : BRIDGE }
    if (query.includes('RfmSnapshots')) return { rfmSnapshots: o.snaps ?? SNAPS }
    if (query.includes('SegmentTransitions')) return { segmentTransitions: o.trans ?? { ...TRANS, fromLabel: String(variables?.from) } }
    if (query.includes('SalesTrend')) return { salesTrend: o.trend ?? [{ period: '2011-W44', periodStart: '2011-11-27', periodEnd: '2011-12-03', revenue: '1.00', orders: 1, units: 1, customers: 1, lastYearRevenue: '250000.00', yoyPct: null, isPartial: false }] }
    return {}
  })
}
const mount = () => renderWithProviders(<Insight />)
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('kartu prakiraan', () => {
  it('memuat lalu menampilkan total, label perkiraan, laju, dan grafik dengan garis basis', async () => {
    api()
    mount()
    const card = screen.getByTestId('insight-forecast')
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
    expect(await screen.findByTestId('insight-forecast-empty')).toHaveTextContent('Data belum cukup')
  })
  it('galat -> peringatan dengan Coba lagi', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ errors: [{ message: 'x', extensions: { code: 'INTERNAL' } }] }), { status: 200, headers: { 'content-type': 'application/json' } })))
    mount()
    const card = screen.getByTestId('insight-forecast')
    expect(await within(card).findByRole('alert')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Coba lagi' })).toBeInTheDocument()
  })
  it('bahasa Inggris: label dan format angka', async () => {
    api()
    renderWithProviders(<Insight />, 'en')
    expect(await screen.findByText('Estimate, based on a single year')).toBeInTheDocument()
    expect(screen.getByTestId('forecast-actual')).toHaveTextContent('£12,000,000')
    expect(screen.getByTestId('forecast-growth')).toHaveTextContent('+12.3%')
  })
})

describe('kartu jembatan', () => {
  it('subjudul menyatakan minggu 1..k kedua tahun; rincian efek bertanda', async () => {
    api()
    mount()
    const card = screen.getByTestId('insight-bridge')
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
    expect(await screen.findByTestId('insight-bridge-empty')).toBeInTheDocument()
  })
})

describe('kartu transisi segmen', () => {
  it('bawaan = dua potret terakhir; sel punya aria-label dengan jumlah; total baris dan kolom', async () => {
    const fn = api()
    mount()
    const card = screen.getByTestId('insight-transitions')
    expect(await within(card).findByTestId('matrix-scroll')).toBeInTheDocument()
    const from = within(card).getByTestId('snapshot-from') as HTMLSelectElement
    const to = within(card).getByTestId('snapshot-to') as HTMLSelectElement
    expect(from.value).toBe('2011-06-25')
    expect(to.value).toBe('2011-09-24')
    expect(within(from).getByRole('option', { name: /TR 2011 K2/ })).toBeInTheDocument()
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
    const card = screen.getByTestId('insight-transitions')
    await within(card).findByTestId('matrix-scroll')
    expect(card.querySelectorAll('[data-cell^="NEW_ENTRANT|"]')).toHaveLength(2)
    expect(card.querySelectorAll('[data-cell$="|NEW_ENTRANT"]')).toHaveLength(0)
    expect(card.querySelectorAll('[data-row-total]')).toHaveLength(3)
  })
  it('baris asal "Belum ada" berlabel Inggris', async () => {
    api()
    renderWithProviders(<Insight />, 'en')
    expect(await screen.findByText('Not yet a customer')).toBeInTheDocument()
  })
  it('mengganti potret mengirim ulang query; from >= to menampilkan pesan dan tidak mengirim', async () => {
    const fn = api()
    mount()
    const card = screen.getByTestId('insight-transitions')
    await within(card).findByTestId('matrix-scroll')
    await userEvent.selectOptions(within(card).getByTestId('snapshot-from'), '2011-03-26')
    await waitFor(() => expect(fn.mock.calls.some((c) => (c[1] as { body: string }).body.includes('"from":"2011-03-26"'))).toBe(true))
    const before = fn.mock.calls.length
    await userEvent.selectOptions(within(card).getByTestId('snapshot-from'), '2011-09-24')
    expect(await within(card).findByRole('alert')).toHaveTextContent('Pilih dua potret yang berbeda')
    expect(fn.mock.calls.length).toBe(before)
  })
  it('kurang dari dua potret -> pesan', async () => {
    api({ snaps: [SNAPS[0]] })
    mount()
    expect(await screen.findByTestId('insight-transitions-empty')).toHaveTextContent('minimal dua potret')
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
  it('item Insight menaut ke /insight dan aktif di halamannya', async () => {
    api()
    renderWithProviders(<MemoryRouter initialEntries={['/insight']}><Header /></MemoryRouter>)
    const link = screen.getByRole('link', { name: 'Insight' })
    expect(link.getAttribute('href')).toMatch(/^\/insight/)
  })
})
