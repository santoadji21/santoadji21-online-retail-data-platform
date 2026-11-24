import { act, cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useLangStore } from '../../i18n'
import { renderWithLang } from '../../test/helpers'
import { CountryList } from './CountryList'
import { DeltaPill } from './DeltaPill'
import { KpiCardsV4 } from './KpiCardsV4'
import type { CountryRow, KpisData, ProductRow } from './overviewTypes'
import { TopProducts } from './TopProducts'

afterEach(() => {
  cleanup()
  useLangStore.getState().setLang('id')
})

const kpis: KpisData = {
  revenue: '17068582.72', orders: 1000, units: 5000, customers: 5878, avgOrderValue: '425.50',
  dataFrom: '2009-12-01', dataTo: '2011-12-09', isPartial: true,
  yoy: { revenuePct: 12.5, ordersPct: 1, customersPct: -3.2, avgOrderValuePct: null },
}
const row = (country: string): CountryRow => ({ country, revenue: '579000.00', orders: 10, customers: 5, sharePct: 68.94, yoyPct: null })
const prod = (n: number): ProductRow => ({ stockCode: `C${n}`, description: `PRODUCT NUMBER ${n}`, units: 1, revenue: String(800000 - n * 1000) + '.00', sharePct: 1.25 })

describe('DeltaPill en', () => {
  it('label dan angka bahasa Inggris', () => {
    renderWithLang(<DeltaPill value={5.5} />, 'en')
    expect(screen.getByLabelText('up 5.5% vs last year')).toHaveTextContent('▲ 5.5%')
    cleanup()
    renderWithLang(<DeltaPill value={-3.2} />, 'en')
    expect(screen.getByLabelText('down 3.2% vs last year')).toBeInTheDocument()
    cleanup()
    renderWithLang(<DeltaPill value={0} />, 'en')
    expect(screen.getByLabelText('unchanged vs last year')).toHaveTextContent('0.0%')
    cleanup()
    renderWithLang(<DeltaPill value={null} />, 'en')
    expect(screen.getByLabelText('no comparison with last year')).toBeInTheDocument()
    cleanup()
    renderWithLang(<DeltaPill value={null} unavailableLabel="x" />, 'en')
    expect(screen.getByLabelText('x')).toBeInTheDocument()
  })
})

describe('KpiCardsV4 en', () => {
  it('judul, angka, dan delta bahasa Inggris', () => {
    renderWithLang(<KpiCardsV4 kpis={kpis} championsShare={{ pct: 68.9 }} />, 'en')
    expect(screen.getByText('Total Customers')).toBeInTheDocument()
    expect(screen.getByText('5,878')).toBeInTheDocument()
    expect(screen.getByText('£17.07M')).toBeInTheDocument()
    expect(screen.getByText('£425.50')).toBeInTheDocument()
    expect(screen.getByText('68.9%')).toBeInTheDocument()
    expect(screen.getByText('Champions Revenue Share')).toBeInTheDocument()
    expect(screen.getByText('identified customers · all data, ignores filters')).toBeInTheDocument()
    expect(screen.getByLabelText('up 12.5% vs last year')).toBeInTheDocument()
    expect(screen.getAllByText('vs last year')).toHaveLength(3)
  })
  it('avg null -> not available', () => {
    renderWithLang(<KpiCardsV4 kpis={{ ...kpis, avgOrderValue: null }} championsShare={null} />, 'en')
    expect(screen.getByText('not available')).toBeInTheDocument()
  })
  it('ganti bahasa saat berjalan memperbarui teks tanpa remount', () => {
    renderWithLang(<KpiCardsV4 kpis={kpis} championsShare={{ pct: 69 }} />, 'id')
    const card = screen.getByTestId('kpi-champions')
    expect(screen.getByText('£17,07M')).toBeInTheDocument()
    act(() => useLangStore.getState().setLang('en'))
    expect(screen.getByText('£17.07M')).toBeInTheDocument()
    expect(screen.getByText('Total Customers')).toBeInTheDocument()
    expect(screen.getByTestId('kpi-champions')).toBe(card)
  })
})

describe('CountryList en', () => {
  it('kosong dan baris', () => {
    const { container } = renderWithLang(<CountryList rows={[]} selected={[]} />, 'en')
    expect(container.textContent).toContain('No country data')
    cleanup()
    const r = renderWithLang(<CountryList rows={[row('France')]} selected={[]} />, 'en')
    expect(r.container.textContent).toContain('Share: 68.9%')
    expect(r.container.textContent).toContain('£579K')
    expect(screen.getByLabelText('no comparison')).toBeInTheDocument()
    act(() => useLangStore.getState().setLang('id'))
    expect(r.container.textContent).toContain('Porsi : 68,9%')
  })
})

describe('TopProducts en', () => {
  it('teks dan angka bahasa Inggris, nama produk tetap', () => {
    const rows = Array.from({ length: 8 }, (_, i) => prod(i + 1))
    const { container } = renderWithLang(<TopProducts rows={rows} />, 'en')
    expect(container.textContent).toContain('1.3% of revenue')
    expect(container.textContent).toContain('Product Number 1')
    expect(container.textContent).toContain('Shipping/fee/voucher codes are hidden from the product list')
    expect(container.textContent).toContain('£799K')
    cleanup()
    const e = renderWithLang(<TopProducts rows={[]} />, 'en')
    expect(e.container.textContent).toContain('No product data')
  })
})
