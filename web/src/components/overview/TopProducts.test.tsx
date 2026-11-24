import { cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderWithProviders } from '../../test/helpers'
import { TopProducts } from './TopProducts'
import type { ProductRow } from './overviewTypes'

afterEach(cleanup)

const prod = (n: number, revenue: string, over: Partial<ProductRow> = {}): ProductRow => ({
  stockCode: `C${n}`, description: `PRODUCT NUMBER ${n}`, units: 100, revenue, sharePct: 1.25, ...over,
})
const eight = () => Array.from({ length: 8 }, (_, i) => prod(i + 1, String(800000 - i * 100000) + '.00'))

describe('TopProducts', () => {
  it('daftar kosong -> keadaan kosong', () => {
    const { container } = renderWithProviders(<TopProducts rows={[]} scope="x" />)
    expect(container.textContent).toContain('Belum ada data produk')
  })
  it('podium tampil urutan 2-1-3 dengan peringkat 1 di tengah', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} scope="x" />)
    const ranks = [...container.querySelectorAll('[data-podium]')].map((e) => e.getAttribute('data-podium'))
    expect(ranks).toEqual(['2', '1', '3'])
    expect(container.querySelectorAll('[data-prow]').length).toBe(5)
  })
  it('nama title case, title penuh, share "dari revenue"', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} scope="x" />)
    const first = container.querySelector('[data-podium="1"]') as HTMLElement
    expect(first.textContent).toContain('Product Number 1')
    expect(first.querySelector('[title="PRODUCT NUMBER 1"]')).toBeTruthy()
    expect(first.textContent).toContain('1,3% dari revenue')
    expect(first.textContent).toContain('£800K')
  })
  it('total 8 produk dari string desimal tepat dengan BigInt', () => {
    const rows = [prod(1, '310000.10'), prod(2, '305000.20')]
    const { container } = renderWithProviders(<TopProducts rows={rows} scope="x" />)
    expect(container.textContent).toContain('total 2 produk')
    expect(container.textContent).toContain('£615K')
  })
  it('bilah proporsional terhadap peringkat 1 (persen bulat)', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} scope="x" />)
    const bars = [...container.querySelectorAll('[data-bar]')].map((e) => (e as HTMLElement).style.width)
    expect(bars).toEqual(['62%', '50%', '37%', '25%', '12%'])
  })
  it('kurang dari tiga atau delapan produk tidak crash', () => {
    for (const n of [1, 2, 3, 5]) {
      const { container } = renderWithProviders(<TopProducts rows={eight().slice(0, n)} scope="x" />)
      expect(container.querySelectorAll('[data-podium]').length).toBe(Math.min(n, 3))
      expect(container.querySelectorAll('[data-prow]').length).toBe(Math.max(0, n - 3))
      cleanup()
    }
  })
  it('nama 80 karakter terpotong (clamp/ellipsis) dan teks aneh bukan HTML', () => {
    const rows = [prod(1, '100.00', { description: '<B>' + 'X'.repeat(80) + '</B>' }), ...eight().slice(1, 5)]
    const { container } = renderWithProviders(<TopProducts rows={rows} scope="x" />)
    expect(container.querySelector('b')).toBeNull()
    const t = container.querySelector('[data-podium="1"] [title]') as HTMLElement
    expect(t.getAttribute('title')).toBe('<B>' + 'X'.repeat(80) + '</B>')
    expect(getComputedStyle(t).overflow).toBe('hidden')
    const row = container.querySelector('[data-prow] [title]') as HTMLElement
    expect(getComputedStyle(row).textOverflow).toBe('ellipsis')
  })
  it('catatan kode non-produk', () => {
    const { container } = renderWithProviders(<TopProducts rows={eight()} scope="x" />)
    expect(container.textContent).toContain('Kode ongkir/biaya/voucher disembunyikan dari daftar produk')
  })
})
