import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { colorVar } from '../../lib/tokenVar'
import { mockGraphql, renderWithProviders } from '../../test/helpers'
import { summarizeProducts, TopProducts } from './TopProducts'
import type { ProductRow } from './overviewTypes'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const prod = (n: number, revenue: string, over: Partial<ProductRow> = {}): ProductRow => ({
  stockCode: `C${n}`, description: `PRODUCT NUMBER ${n}`, units: 100, revenue, sharePct: 1.25, ...over,
})
const eight = () => Array.from({ length: 8 }, (_, i) => prod(i + 1, String(800000 - i * 100000) + '.00'))

describe('TopProducts', () => {
  it('daftar kosong -> keadaan kosong', () => {
    const { container } = renderWithProviders(<TopProducts rows={[]} />)
    expect(container.textContent).toContain('Belum ada data produk')
  })
  it('delapan baris seragam urut peringkat; hanya 1-3 berlencana logam', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} />)
    expect([...container.querySelectorAll('[data-prow]')].map((e) => e.getAttribute('data-prow'))).toEqual(['1', '2', '3', '4', '5', '6', '7', '8'])
    expect([...container.querySelectorAll('[data-medal]')].map((e) => e.getAttribute('data-medal'))).toEqual(['gold', 'silver', 'bronze'])
    expect(container.querySelector('[data-podium]')).toBeNull()
  })
  it('nama title case, title penuh, share "dari revenue"', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} />)
    const first = container.querySelector('[data-prow="1"]') as HTMLElement
    expect(first.textContent).toContain('Product Number 1')
    expect(first.querySelector('[title="PRODUCT NUMBER 1"]')).toBeTruthy()
    expect(first.textContent).toContain('1,3% dari revenue')
    expect(first.textContent).toContain('£800K')
  })
  it('total 8 produk dari string desimal tepat dengan BigInt', () => {
    const rows = [prod(1, '310000.10'), prod(2, '305000.20')]
    expect(summarizeProducts(rows)).toEqual({ totalText: '£615K', count: 2 })
    expect(summarizeProducts([])).toBeNull()
  })
  it('bilah proporsional terhadap peringkat 1 (persen bulat)', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} />)
    const bars = [...container.querySelectorAll('[data-bar]')].map((e) => (e as HTMLElement).style.width)
    expect(bars).toEqual(['100%', '87%', '75%', '62%', '50%', '37%', '25%', '12%'])
  })
  it('kurang dari delapan produk tidak crash', () => {
    for (const n of [1, 2, 3, 5]) {
      const { container } = renderWithProviders(<TopProducts rows={eight().slice(0, n)} />)
      expect(container.querySelectorAll('[data-prow]').length).toBe(n)
      cleanup()
    }
  })
  it('nama 80 karakter terpotong (ellipsis) dan teks aneh bukan HTML', () => {
    const rows = [prod(1, '100.00', { description: '<B>' + 'X'.repeat(80) + '</B>' }), ...eight().slice(1, 5)]
    const { container } = renderWithProviders(<TopProducts rows={rows} />)
    expect(container.querySelector('b')).toBeNull()
    const t = container.querySelector('[data-prow="1"] [title]') as HTMLElement
    expect(t.getAttribute('title')).toBe('<B>' + 'X'.repeat(80) + '</B>')
    expect(getComputedStyle(t).textOverflow).toBe('ellipsis')
  })
  it('catatan kode non-produk', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} />)
    expect(container.textContent).toContain('Kode ongkir/biaya/voucher disembunyikan dari daftar produk')
  })
  it('lencana logam memakai token podium.*.icon; peringkat 4+ netral', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} />)
    const metal = { 1: 'gold', 2: 'silver', 3: 'bronze' } as const
    for (const rank of [1, 2, 3] as const) {
      const badge = container.querySelector(`[data-prow="${rank}"] [data-rank-badge]`) as HTMLElement
      expect(badge.style.background).toContain(colorVar(`podium.${metal[rank]}.icon`))
      expect(badge.textContent).toBe(String(rank))
    }
    expect((container.querySelector('[data-prow="4"] [data-rank-badge]') as HTMLElement).style.background).toBe('')
  })
  it('baris seragam dengan daftar negara: bg.subtle, sudut chip, tinggi minimum sama, tumbuh mengisi kartu', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} />)
    for (const r of [1, 4, 8]) {
      const row = container.querySelector(`[data-prow="${r}"]`) as HTMLElement
      const cs = getComputedStyle(row)
      expect(cs.minHeight).toBe('56px')
      expect(cs.flexGrow).toBe('1')
    }
    const kids = [...(container.querySelector('[data-prow="4"]') as HTMLElement).children] as HTMLElement[]
    expect(kids).toHaveLength(4)
    expect(getComputedStyle(kids[2]).width).toBe('70px')
    expect(getComputedStyle(kids[3]).width).toBe('60px')
  })
})

const COMPANIONS = [
  { stockCode: 'Z1', name: 'GREEN TEACUP', pairOrders: 1234, confidence: 0.4231, lift: 9.1 },
  { stockCode: 'Z2', name: 'RED TEACUP', pairOrders: 80, confidence: 0.1, lift: 2 },
]
const bodies = (fn: ReturnType<typeof mockGraphql>) => fn.mock.calls.map((c) => JSON.parse((c[1] as { body: string }).body) as { query: string; variables: Record<string, unknown> })

describe('TopProducts: sering dibeli bersama', () => {
  it('baris adalah tombol asli dengan aria-expanded dan kursor pointer', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} />)
    const row = container.querySelector('[data-prow="1"]') as HTMLElement
    expect(row.tagName).toBe('BUTTON')
    expect(row).toHaveAttribute('aria-expanded', 'false')
    expect(getComputedStyle(row).cursor).toBe('pointer')
  })
  it('klik membuka pendamping (nama, pesanan, confidence) memakai filter tanggal; satu produk sekaligus', async () => {
    const fn = mockGraphql(() => ({ productCompanions: COMPANIONS }))
    const { container } = renderWithProviders(<TopProducts rows={eight()} filter={{ from: '2011-01-01', to: '2011-03-31' }} />)
    const r1 = container.querySelector('[data-prow="1"]') as HTMLElement
    await userEvent.click(r1)
    expect(r1).toHaveAttribute('aria-expanded', 'true')
    const panel = await screen.findByTestId('companions')
    const li = await within(panel).findByText('Green Teacup')
    expect(li.closest('li')).toHaveTextContent('1.234 pesanan bersama, confidence 42,3%')
    expect(within(panel).getAllByRole('listitem')).toHaveLength(2)
    expect(panel).toHaveTextContent('Sering dibeli bersama')
    expect(bodies(fn)[0].variables).toEqual({ stockCode: 'C1', filter: { from: '2011-01-01', to: '2011-03-31' }, limit: 5 })
    const r2 = container.querySelector('[data-prow="2"]') as HTMLElement
    await userEvent.click(r2)
    expect(r1).toHaveAttribute('aria-expanded', 'false')
    expect(r2).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByTestId('companions')).toHaveLength(1)
    await userEvent.click(r2)
    await waitFor(() => expect(screen.queryByTestId('companions')).toBeNull())
  })
  it('kosong -> pesan belum cukup pembelian bersama', async () => {
    mockGraphql(() => ({ productCompanions: [] }))
    const { container } = renderWithProviders(<TopProducts rows={eight()} />)
    await userEvent.click(container.querySelector('[data-prow="1"]') as HTMLElement)
    expect(await screen.findByTestId('companions-empty')).toHaveTextContent('Belum cukup pembelian bersama')
  })
  it('bahasa Inggris', async () => {
    mockGraphql(() => ({ productCompanions: COMPANIONS }))
    const { container } = renderWithProviders(<TopProducts rows={eight()} />, 'en')
    await userEvent.click(container.querySelector('[data-prow="1"]') as HTMLElement)
    expect(await screen.findByText('Often bought together')).toBeInTheDocument()
    expect(await screen.findByText(/1,234 orders together, confidence 42\.3%/)).toBeInTheDocument()
  })
})
