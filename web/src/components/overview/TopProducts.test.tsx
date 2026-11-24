import { cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { colorVar } from '../../lib/tokenVar'
import { renderWithProviders } from '../../test/helpers'
import { summarizeProducts, TopProducts } from './TopProducts'
import type { ProductRow } from './overviewTypes'

afterEach(cleanup)

const prod = (n: number, revenue: string, over: Partial<ProductRow> = {}): ProductRow => ({
  stockCode: `C${n}`, description: `PRODUCT NUMBER ${n}`, units: 100, revenue, sharePct: 1.25, ...over,
})
const eight = () => Array.from({ length: 8 }, (_, i) => prod(i + 1, String(800000 - i * 100000) + '.00'))

describe('TopProducts', () => {
  it('daftar kosong -> keadaan kosong', () => {
    const { container } = renderWithProviders(<TopProducts rows={[]} />)
    expect(container.textContent).toContain('Belum ada data produk')
  })
  it('podium tampil urutan 2-1-3 dengan peringkat 1 di tengah', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} />)
    const ranks = [...container.querySelectorAll('[data-podium]')].map((e) => e.getAttribute('data-podium'))
    expect(ranks).toEqual(['2', '1', '3'])
    expect(container.querySelectorAll('[data-prow]').length).toBe(5)
  })
  it('nama title case, title penuh, share "dari revenue"', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} />)
    const first = container.querySelector('[data-podium="1"]') as HTMLElement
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
    expect(bars).toEqual(['62%', '50%', '37%', '25%', '12%'])
  })
  it('kurang dari tiga atau delapan produk tidak crash', () => {
    for (const n of [1, 2, 3, 5]) {
      const { container } = renderWithProviders(<TopProducts rows={eight().slice(0, n)} />)
      expect(container.querySelectorAll('[data-podium]').length).toBe(Math.min(n, 3))
      expect(container.querySelectorAll('[data-prow]').length).toBe(Math.max(0, n - 3))
      cleanup()
    }
  })
  it('nama 80 karakter terpotong (clamp/ellipsis) dan teks aneh bukan HTML', () => {
    const rows = [prod(1, '100.00', { description: '<B>' + 'X'.repeat(80) + '</B>' }), ...eight().slice(1, 5)]
    const { container } = renderWithProviders(<TopProducts rows={rows} />)
    expect(container.querySelector('b')).toBeNull()
    const t = container.querySelector('[data-podium="1"] [title]') as HTMLElement
    expect(t.getAttribute('title')).toBe('<B>' + 'X'.repeat(80) + '</B>')
    expect(getComputedStyle(t).overflow).toBe('hidden')
    const row = container.querySelector('[data-prow] [title]') as HTMLElement
    expect(getComputedStyle(row).textOverflow).toBe('ellipsis')
  })
  it('catatan kode non-produk', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} />)
    expect(container.textContent).toContain('Kode ongkir/biaya/voucher disembunyikan dari daftar produk')
  })
  it('podium lembut: gradien token gold/silver/bronze, ikon dan angka berwarna token, tinggi minimum prototipe', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} />)
    const metal = { 1: 'gold', 2: 'silver', 3: 'bronze' } as const
    for (const rank of [1, 2, 3] as const) {
      const card = container.querySelector(`[data-podium="${rank}"]`) as HTMLElement
      const m = metal[rank]
      expect(card.style.background).toContain(colorVar(`podium.${m}.from`))
      expect(card.style.background).toContain(colorVar(`podium.${m}.to`))
      expect(card.style.minHeight).toBe(rank === 1 ? '190px' : '166px')
      const icon = card.querySelector('[data-podium-icon]') as HTMLElement
      expect(icon.style.background).toContain(colorVar(`podium.${m}.icon`))
      const num = card.querySelector('[data-podium-number]') as HTMLElement
      expect(num.style.color).toBe(colorVar(`podium.${m}.number`))
      expect(num.textContent).toBe(String(rank))
    }
    expect((container.querySelector('[data-podium="1"]') as HTMLElement).style.boxShadow).toContain(colorVar('podium.gold.shadow'))
    expect((container.querySelector('[data-podium="2"]') as HTMLElement).style.boxShadow).toBe('')
  })
  it('kolom podium 1fr 1.12fr 1fr', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} />)
    const grid = container.querySelector('[data-podium="1"]')!.parentElement as HTMLElement
    expect(grid.style.gridTemplateColumns).toBe('1fr 1.12fr 1fr')
  })
  it('baris 4-8 satu baris: peringkat | nama | bilah 70x5 | nilai 60px, dengan garis atas', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} />)
    const row = container.querySelector('[data-prow="4"]') as HTMLElement
    const kids = [...row.children] as HTMLElement[]
    expect(kids).toHaveLength(4)
    expect(kids[0].textContent).toBe('4')
    expect(kids[1].getAttribute('title')).toBe('PRODUCT NUMBER 4')
    const track = kids[2]
    expect(track.querySelector('[data-bar]')).toBeTruthy()
    expect(getComputedStyle(track).width).toBe('70px')
    expect(getComputedStyle(track).height).toBe('5px')
    expect(getComputedStyle(kids[3]).width).toBe('60px')
    expect(kids[3].textContent).toMatch(/^£/)
    expect(getComputedStyle(row).borderTopWidth).toBe('1px')
    expect(getComputedStyle(row).minHeight).toBe('44px')
  })
})
