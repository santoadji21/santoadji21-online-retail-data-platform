import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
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

const hexProps: { rows: unknown }[] = []
vi.mock('../components/overview/HexMap', () => ({
  HexMap: (props: { rows: readonly unknown[] }) => {
    hexProps.push(props)
    return <div data-testid="hexmap">negara:{props.rows.length}</div>
  },
}))

const TREND = [
  { period: '2011-12', periodStart: '2011-12-01', periodEnd: '2011-12-31', revenue: '500.00', orders: 1, units: 1, customers: 1, lastYearRevenue: null, yoyPct: null, isPartial: true },
]
const COUNTRIES = [
  { country: 'United Kingdom', revenue: '15000000.00', orders: 30000, customers: 5000, sharePct: 87.9, yoyPct: null },
  { country: 'France', revenue: '500000.00', orders: 900, customers: 90, sharePct: 2.9, yoyPct: null },
]
const PRODUCTS = [{ stockCode: '85123A', description: 'WHITE HANGING HEART', units: 100, revenue: '1000.00', sharePct: 1.5 }]
const RFM = {
  asOf: '2011-12-09',
  totalCustomers: 1000,
  totalRevenue: '1000000.00',
  segments: [
    { segment: 'Champions', customers: 200, revenue: '600000.00', revenueSharePct: 60, revenuePerCustomer: '3000.00' },
    { segment: 'Lost', customers: 800, revenue: '400000.00', revenueSharePct: 40, revenuePerCustomer: '500.00' },
  ],
}
const ok = (b: { query: string }) => {
  if (b.query.includes('salesTrend')) return { salesTrend: TREND }
  if (b.query.includes('countrySummary')) return { countrySummary: COUNTRIES }
  if (b.query.includes('topProducts')) return { topProducts: PRODUCTS }
  if (b.query.includes('rfmSegments')) return { rfmSegments: RFM }
  return { kpis: KPIS }
}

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
  it('tombol Ekspor ada di kartu Revenue per Negara dan Produk Teratas, aktif bila ada data', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    const country = (await screen.findByTestId('country-list')).closest('div[class]')!.parentElement as HTMLElement
    await waitFor(() => expect(within(country).getByRole('button', { name: 'Ekspor tabel ini' })).toBeEnabled())
    const products = screen.getByTestId('products-header')
    await waitFor(() => expect(within(products).getByRole('button', { name: 'Ekspor tabel ini' })).toBeEnabled())
  })

  it('menjelaskan arti periode parsial dan geseran 364 hari perbandingan tahun lalu', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findByTestId('chart')
    expect(screen.getByTestId('partial-note')).toHaveTextContent(
      'Periode parsial: belum seluruhnya tercakup data (2009-12-01 s/d 2011-12-09) atau terpotong filter.',
    )
    // toggle bandingkan tahun lalu dihapus: seri tahun lalu selalu tampil di kartu tren
    expect(screen.queryByRole('checkbox', { name: 'Bandingkan tahun lalu' })).toBeNull()
  })

  it('menampilkan KPI dan grafik dari API (hook sungguhan, fetch dimock)', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    expect((await screen.findAllByText('£17,07M')).length).toBeGreaterThan(0)
    expect(await screen.findByTestId('chart')).toHaveTextContent('seri:2') // LY aktif secara default
  })

  it('variabel query dibangun dari store: default tanpa filter, lalu setelah filter berubah', async () => {
    const f = mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findByTestId('chart')
    expect(lastOf(f, 'Kpis').variables).toEqual({ filter: {} })
    expect(lastOf(f, 'SalesTrend').variables).toEqual({ filter: {}, grain: 'MONTH', compareLastYear: true }) // default AKTIF (desain pemilik)

    act(() => useFiltersStore.getState().set({ from: '2010-01-01', to: '2010-06-30', countries: ['France'], grain: 'QUARTER', compareLastYear: true }))
    await waitFor(() => expect(lastOf(f, 'SalesTrend').variables.grain).toBe('QUARTER'))
    const filter = { from: '2010-01-01', to: '2010-06-30', countries: ['France'] }
    expect(lastOf(f, 'Kpis').variables).toEqual({ filter })
    expect(lastOf(f, 'SalesTrend').variables).toEqual({ filter, grain: 'QUARTER', compareLastYear: true })

    act(() => useFiltersStore.getState().set({ from: undefined, countries: [] }))
    await waitFor(() => expect(lastOf(f, 'Kpis').variables).toEqual({ filter: { to: '2010-06-30' } }))
  })

  it('seri tahun lalu (LY) tampil secara bawaan tanpa toggle', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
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
    expect((await screen.findAllByText('£17,07M')).length).toBeGreaterThan(0)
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

  it('saat idle node status tidak memakai ruang tata letak (overlay, tersembunyi secara visual)', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findByTestId('chart')
    expect(screen.getByTestId('stale-status').style.position).toBe('absolute')
    expect(screen.queryByTestId('busy-progress')).not.toBeInTheDocument()
  })

  it('selama basi: teks terlihat di alur, progres overlay absolut', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findAllByText('£17,07M')
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    vi.stubGlobal('fetch', vi.fn(async (_u: unknown, init?: { body?: string }) => {
      await gate
      return new Response(JSON.stringify({ data: ok(JSON.parse(init?.body ?? '{}')) }), { status: 200, headers: { 'content-type': 'application/json' } })
    }))
    act(() => useFiltersStore.getState().set({ grain: 'QUARTER' }))
    const node = await screen.findByText(/Memuat data untuk filter baru/)
    expect(node.style.position).not.toBe('absolute')
    expect(getComputedStyle(screen.getByTestId('busy-progress')).position).toBe('absolute')
    release()
  })

  it('kontrak HexMap: rows adalah larik objek persis {country, revenue}, tanpa field lain', async () => {
    mockGraphql(ok)
    hexProps.length = 0
    renderWithProviders(<Overview />)
    await screen.findByText('negara:2')
    const rows = hexProps[hexProps.length - 1].rows as Record<string, unknown>[]
    expect(Array.isArray(rows)).toBe(true)
    expect(rows).toHaveLength(2)
    for (const r of rows) expect(Object.keys(r).sort()).toEqual(['country', 'revenue'])
    expect(rows[0]).toEqual({ country: 'United Kingdom', revenue: '15000000.00' })
  })

  it('"Atur ulang" menyalakan kembali semua segmen RFM', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findByTestId('hexmap')
    await userEvent.click(screen.getByRole('button', { name: /RFM/ }))
    const boxes = () => within(screen.getByRole('group', { name: 'Segmen RFM' })).getAllByRole('checkbox') as HTMLInputElement[]
    expect(boxes().every((c) => c.checked)).toBe(true)
    await userEvent.click(boxes()[0])
    await userEvent.click(boxes()[1])
    expect(boxes().filter((c) => !c.checked)).toHaveLength(2)
    await userEvent.click(screen.getByRole('button', { name: 'Atur ulang' }))
    if (!screen.queryByRole('group', { name: 'Segmen RFM' })) await userEvent.click(screen.getByRole('button', { name: /RFM/ }))
    expect(boxes().every((c) => c.checked)).toBe(true)
  })

  it('catatan parsial berada di kartu tren (bersama grafik dan legenda Parsial)', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    const chart = await screen.findByTestId('chart')
    expect(chart.closest('[class*="css-"]')?.parentElement?.contains(screen.getByTestId('partial-note')) || screen.getByTestId('partial-note').parentElement?.contains(chart)).toBe(true)
  })

  it('catatan periode parsial memakai batas data dari KPI', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findAllByText('£17,07M')
    expect(screen.getByTestId('partial-note')).toHaveTextContent(`(${KPIS.dataFrom} s/d ${KPIS.dataTo})`)
  })

  it('tren kosong menampilkan pesan kosong', async () => {
    mockGraphql((b) => (b.query.includes('salesTrend') ? { salesTrend: [] } : ok(b)))
    renderWithProviders(<Overview />)
    expect(await screen.findByText('Tidak ada data untuk filter ini.')).toBeInTheDocument()
  })

  it('filter tanpa baris (orders 0): KPI juga menampilkan keadaan kosong, bukan kartu nol', async () => {
    mockGraphql((b) =>
      b.query.includes('salesTrend')
        ? { salesTrend: [] }
        : !b.query.includes('kpis')
        ? ok(b)
        : { kpis: { ...KPIS, revenue: '0.00', orders: 0, units: 0, customers: 0, avgOrderValue: null, isPartial: false } },
    )
    renderWithProviders(<Overview />)
    await waitFor(() => expect(screen.getAllByText('Tidak ada data untuk filter ini.')).toHaveLength(2))
    expect(screen.queryByText('Total Revenue')).not.toBeInTheDocument()
    expect(screen.queryByText('£0,00')).not.toBeInTheDocument()
    expect(screen.queryByText('tidak tersedia')).not.toBeInTheDocument()
  })

  it('data sebelumnya tetap tampil dan grafik tidak di-remount selama permintaan berikutnya tertunda', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    const chart = await screen.findByTestId('chart')
    await screen.findAllByText('£17,07M')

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
    expect(screen.getAllByText('£17,07M').length).toBeGreaterThan(0)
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
    useFiltersStore.getState().set({ compareLastYear: false })
    renderWithProviders(<Overview />)
    await screen.findByTestId('chart')
    await userEvent.click(screen.getByRole('button', { name: 'Tabel' }))
    expect(screen.queryByRole('columnheader', { name: 'Tahun lalu' })).not.toBeInTheDocument()

    const release = gated()
    act(() => useFiltersStore.getState().set({ compareLastYear: true }))
    await screen.findByText(/Memuat data untuk filter baru/)
    expect(screen.queryByRole('columnheader', { name: 'Tahun lalu' })).not.toBeInTheDocument()

    release()
    expect(await screen.findByRole('columnheader', { name: 'Tahun lalu' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Grafik' }))
    expect(await screen.findByTestId('chart')).toHaveTextContent('seri:2')
  })

  it('kelima hook dipanggil dengan variabel benar: countrySummary tanpa countries, rfmSegments tanpa variabel', async () => {
    const f = mockGraphql(ok)
    act(() => useFiltersStore.getState().set({ from: '2010-01-01', to: '2010-06-30', countries: ['France'] }))
    renderWithProviders(<Overview />)
    await screen.findByTestId('hexmap')
    await screen.findByText('Produk Teratas')
    const filter = { from: '2010-01-01', to: '2010-06-30', countries: ['France'] }
    expect(lastOf(f, 'Kpis').variables).toEqual({ filter })
    expect(lastOf(f, 'SalesTrend').variables).toEqual({ filter, grain: 'MONTH', compareLastYear: true })
    expect(lastOf(f, 'TopProducts').variables).toEqual({ filter, first: 8 })
    expect(lastOf(f, 'CountrySummary').variables).toEqual({ filter: { from: '2010-01-01', to: '2010-06-30' } })
    const rfm = lastOf(f, 'RfmSegments').variables
    expect(rfm === undefined || Object.keys(rfm).length === 0).toBe(true)
  })

  it('countrySummary gagal: blok negara dan peta menampilkan galat + Coba lagi, KPI dan tren tetap tampil', async () => {
    const fn = vi.fn(async (_u: unknown, init?: { body?: string }) => {
      const body = JSON.parse(init?.body ?? '{}') as { query: string }
      if (body.query.includes('countrySummary')) throw new TypeError('Failed to fetch')
      return new Response(JSON.stringify({ data: ok(body) }), { status: 200, headers: { 'content-type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fn)
    renderWithProviders(<Overview />)
    expect((await screen.findAllByText('£17,07M')).length).toBeGreaterThan(0)
    expect(await screen.findByTestId('chart')).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2))
    expect(screen.getAllByRole('button', { name: 'Coba lagi' })).toHaveLength(2)
    expect(screen.queryByTestId('hexmap')).not.toBeInTheDocument()
  })

  it('baris 3: kartu Ringkasan Segmen lalu kartu Peta, dua blok lebar penuh bertumpuk (bukan satu baris flex)', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findByTestId('hexmap')
    const seg = await screen.findByTestId('segment-card')
    const map = screen.getByTestId('map-card')
    expect(seg.compareDocumentPosition(map) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(seg.parentElement).toBe(map.parentElement)
    expect(seg.parentElement).toHaveAttribute('data-testid', 'row-3')
    expect(getComputedStyle(seg.parentElement as HTMLElement).flexWrap).not.toBe('wrap')
    expect(getComputedStyle(seg).flexBasis).not.toMatch(/px/)
    expect(within(seg).getByRole('heading', { level: 2 })).toBeInTheDocument()
    expect(within(map).getByRole('heading', { level: 2 })).toBeInTheDocument()
    expect(within(map).getByText('Total revenue')).toBeInTheDocument()
    expect(within(seg).getByTestId('segment-totals')).toBeInTheDocument()
  })

  it('yoy null: tampil "–", tanpa NaN atau delta 0%', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findByTestId('chart')
    expect(screen.getAllByText('–').length).toBeGreaterThan(0)
    const body = document.body.textContent ?? ''
    expect(body).not.toContain('NaN')
    expect(body).not.toMatch(/(^|[^\d,])0%/)
  })

  it('menu segmen RFM mengubah total donat tanpa permintaan jaringan baru', async () => {
    const f = mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findByTestId('hexmap')
    await screen.findByText('1.000')
    const before = f.mock.calls.length
    await userEvent.click(screen.getByRole('button', { name: /RFM/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Hilang' }))
    expect(await screen.findByText('200')).toBeInTheDocument()
    expect(screen.queryByText('1.000')).not.toBeInTheDocument()
    expect(f.mock.calls.length).toBe(before)
  })

  it('ganti grain lewat filter bar memanggil tren dengan grain baru', async () => {
    const f = mockGraphql(ok)
    renderWithProviders(<Overview />)
    await screen.findByTestId('chart')
    await userEvent.click(screen.getByRole('button', { name: 'Kuartal' }))
    await waitFor(() => expect(lastOf(f, 'SalesTrend').variables.grain).toBe('QUARTER'))
  })

  it('catatan RFM statis terlihat', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    expect(await screen.findByText(/tidak mengikuti filter tanggal\/negara/)).toBeInTheDocument()
  })

  it('header dan judul kartu peta', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    expect(screen.getByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument()
    expect(screen.getByText('Wawasan pelanggan, kinerja penjualan, dan analitik revenue.')).toBeInTheDocument()
    expect(await screen.findByText('Peta Revenue per Negara')).toBeInTheDocument()
    expect(screen.getByText('Warna heksagon lebih gelap = revenue lebih tinggi')).toBeInTheDocument()
  })

  it('judul dan subjudul kartu mengikuti prototipe desain', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    expect(await screen.findByRole('heading', { name: 'Pelanggan per Segmen RFM' })).toBeInTheDocument()
    expect(screen.queryByText('Segmen Pelanggan (RFM)')).toBeNull()
    expect(screen.getByText('Delapan negara teratas')).toBeInTheDocument()
    expect(screen.getByText('8 produk dengan revenue tertinggi')).toBeInTheDocument()
    expect(screen.getByText('Revenue dan pelanggan per segmen RFM')).toBeInTheDocument()
  })

  it('total produk di kanan header kartu Produk Teratas', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    const total = await screen.findByText('total 1 produk')
    const header = total.closest('[data-testid="products-header"]') as HTMLElement
    expect(header).toBeTruthy()
    expect(within(header).getByRole('heading', { name: 'Produk Teratas' })).toBeInTheDocument()
    expect(header).toHaveTextContent('£1K')
    expect(header).toHaveTextContent('total 1 produk')
  })

  it('KPI berada di baris sendiri di atas kartu tren, bukan di sebelahnya', async () => {
    mockGraphql(ok)
    renderWithProviders(<Overview />)
    const grid = await screen.findByTestId('kpi-grid')
    const row = screen.getByTestId('kpi-row')
    expect(row).toContainElement(grid)
    const note = await screen.findByTestId('partial-note')
    expect(row.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(row).not.toContainElement(note)
  })
})
