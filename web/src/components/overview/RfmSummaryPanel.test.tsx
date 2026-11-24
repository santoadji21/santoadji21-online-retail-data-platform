import { act, cleanup, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderWithLang, renderWithProviders } from '../../test/helpers'
import { useLangStore } from '../../i18n'
import { RfmSummaryPanel, RfmSummaryTotals } from './RfmSummaryPanel'
import { ALL, RFM } from './rfmFixture'

afterEach(cleanup)

describe('RfmSummaryPanel', () => {
  it('total di komponen header terpisah; kartu per segmen, catatan tetap dengan tanggal acuan', () => {
    const t = renderWithProviders(<RfmSummaryTotals rfm={RFM} />)
    expect(t.getByText('£1,00M')).toBeInTheDocument()
    cleanup()
    const { container } = renderWithProviders(<RfmSummaryPanel rfm={RFM} active={ALL} />)
    const champ = within(container.querySelector('[data-card="Champions"]') as HTMLElement)
    expect(champ.getByText('£600K')).toBeInTheDocument()
    expect(champ.getByText('60,0% dari total semua segmen')).toBeInTheDocument()
    expect(champ.getByText('200 plg')).toBeInTheDocument()
    expect(champ.getByText('£3.000,00/plg')).toBeInTheDocument()
    expect(container.textContent).toContain('Segmentasi dihitung atas seluruh data per 2011-12-09 dan tidak mengikuti filter tanggal/negara; hanya pelanggan teridentifikasi.')
  })
  it('"Terbesar" pada revenue terbesar di antara segmen aktif', () => {
    const { container } = renderWithProviders(<RfmSummaryPanel rfm={RFM} active={ALL} />)
    expect([...container.querySelectorAll('[data-badge="terbesar"]')].map((e) => e.closest('[data-card]')?.getAttribute('data-card'))).toEqual(['Champions'])
    cleanup()
    const r = renderWithProviders(<RfmSummaryPanel rfm={RFM} active={new Set(['Loyal Customers', 'At Risk'])} />)
    expect([...r.container.querySelectorAll('[data-badge="terbesar"]')].map((e) => e.closest('[data-card]')?.getAttribute('data-card'))).toEqual(['Loyal Customers'])
  })
  it('pill Terbesar ada di baris header kartu, berbentuk pill ber-token', () => {
    const { container } = renderWithProviders(<RfmSummaryPanel rfm={RFM} active={ALL} />)
    const badge = container.querySelector('[data-badge="terbesar"]') as HTMLElement
    const card = badge.closest('[data-card]') as HTMLElement
    expect(badge.parentElement).toBe(card.firstElementChild)
    expect(badge.parentElement).toHaveTextContent('Champions')
    const css = getComputedStyle(badge)
    expect(css.borderRadius).toBe('99px')
    expect(css.backgroundColor).not.toBe('')
    expect(css.backgroundColor).not.toBe(getComputedStyle(card).backgroundColor)
    expect(css.whiteSpace).toBe('nowrap')
  })
  it('perbandingan revenue memakai BigInt (selisih sen tidak hilang)', () => {
    const rfm = { ...RFM, segments: [
      { ...RFM.segments[0], revenue: '9007199254740993.01' },
      { ...RFM.segments[1], revenue: '9007199254740993.02' },
    ] }
    const { container } = renderWithProviders(<RfmSummaryPanel rfm={rfm} active={new Set(['Champions', 'Loyal Customers'])} />)
    expect(container.querySelector('[data-badge="terbesar"]')?.closest('[data-card]')?.getAttribute('data-card')).toBe('Loyal Customers')
  })
  it('semua mati: pesan kosong tanpa NaN', () => {
    const { container, getByText } = renderWithProviders(<RfmSummaryPanel rfm={RFM} active={new Set()} />)
    expect(getByText('Tidak ada segmen dipilih')).toBeInTheDocument()
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/)
  })
  it('segmen tak dikenal tidak crash', () => {
    const rfm = { ...RFM, segments: [{ segment: 'Baru X', customers: 5, revenue: '10.00', revenueSharePct: 100, revenuePerCustomer: '2.00' }] }
    const { getAllByText } = renderWithProviders(<RfmSummaryPanel rfm={rfm} active={new Set(['Baru X'])} />)
    expect(getAllByText('Baru X').length).toBeGreaterThan(0)
  })
  it('label strip dihitung dari revenue aktif dan berjumlah ~100%', () => {
    const { container } = renderWithProviders(<RfmSummaryPanel rfm={RFM} active={new Set(['Champions', 'Loyal Customers'])} />)
    const labels = [...container.querySelectorAll('[data-strip]')].map((e) => e.textContent ?? '')
    expect(labels).toEqual(['70,6%', '29,4%'])
    expect(container.querySelector('[data-card="Lost"]')?.textContent).toContain('nonaktif')
  })
  it('label strip hanya muncul bila porsi aktif >= 8%', () => {
    const rfm = { ...RFM, segments: [
      { ...RFM.segments[0], revenue: '92.00' },
      { ...RFM.segments[1], revenue: '7.90' },
      { ...RFM.segments[2], revenue: '0.10' },
    ] }
    const { container } = renderWithProviders(<RfmSummaryPanel rfm={rfm} active={new Set(['Champions', 'Loyal Customers', 'At Risk'])} />)
    expect([...container.querySelectorAll('[data-strip]')].map((e) => e.textContent)).toEqual(['92,0%', '', ''])
  })
  it('legenda strip memuat semua segmen dengan urutan sama seperti kartu; nonaktif tanpa persen', () => {
    const { container } = renderWithProviders(<RfmSummaryPanel rfm={RFM} active={new Set(['Champions', 'Loyal Customers'])} />)
    const labels = [...container.querySelectorAll('[data-strip-label]')].map((e) => e.getAttribute('data-strip-label'))
    const cards = [...container.querySelectorAll('[data-card]')].map((e) => e.getAttribute('data-card'))
    expect(labels).toEqual(cards)
    expect(labels).toHaveLength(RFM.segments.length)
    expect(container.querySelector('[data-strip-label="Champions"]')?.textContent).toBe('Champions70,6%')
    expect(container.querySelector('[data-strip-label="Lost"]')?.textContent).not.toMatch(/%/)
  })
  it('jumlah pelanggan memakai pemisah ribuan', () => {
    const rfm = { ...RFM, segments: [{ ...RFM.segments[0], customers: 1234 }] }
    const { container } = renderWithProviders(<RfmSummaryPanel rfm={rfm} active={new Set(['Champions'])} />)
    expect(container.textContent).toContain('1.234 plg')
  })
  it('en: label segmen, badge, angka, dan catatan statis berbahasa Inggris', () => {
    const { container } = renderWithLang(<RfmSummaryPanel rfm={RFM} active={new Set(['Champions', 'Loyal Customers', 'At Risk'])} />, 'en')
    const champ = within(container.querySelector('[data-card="Champions"]') as HTMLElement)
    expect(champ.getByText('Champions')).toBeInTheDocument()
    expect(champ.getByText('Largest')).toBeInTheDocument()
    expect(champ.getByText('60.0% of all segments')).toBeInTheDocument()
    expect(champ.getByText('200 customers')).toBeInTheDocument()
    expect(champ.getByText('£3,000.00/customer')).toBeInTheDocument()
    expect(within(container.querySelector('[data-card="Loyal Customers"]') as HTMLElement).getByText('Loyal customers')).toBeInTheDocument()
    expect(container.querySelector('[data-card="Lost"]')?.textContent).toContain('inactive')
    expect(container.textContent).toContain('Segmentation covers all data as of 2011-12-09 and ignores the date/country filters; identified customers only.')
  })
  it('en: tidak ada segmen dipilih', () => {
    const { getByText } = renderWithLang(<RfmSummaryPanel rfm={RFM} active={new Set()} />, 'en')
    expect(getByText('No segments selected')).toBeInTheDocument()
  })
  it('ganti bahasa saat berjalan merender ulang', () => {
    const { container, getByText } = renderWithProviders(<><RfmSummaryTotals rfm={RFM} /><RfmSummaryPanel rfm={RFM} active={ALL} /></>)
    expect(getByText('1.000 pelanggan')).toBeInTheDocument()
    act(() => useLangStore.getState().setLang('en'))
    expect(getByText('1,000 customers')).toBeInTheDocument()
    expect(container.querySelector('[data-card="At Risk"]')?.textContent).toContain('At risk')
  })
  it('ganti bahasa saat berjalan: teks strip memakai pemisah desimal bahasa baru', () => {
    const { container } = renderWithProviders(<RfmSummaryPanel rfm={RFM} active={new Set(['Champions', 'Loyal Customers'])} />)
    const strip = () => [...container.querySelectorAll('[data-strip]')].map((e) => e.textContent ?? '')
    expect(strip()).toEqual(['70,6%', '29,4%'])
    act(() => useLangStore.getState().setLang('en'))
    expect(strip()).toEqual(['70.6%', '29.4%'])
  })
  it('enam kartu dalam satu grid responsif (6 kolom lebar, 1 kolom ponsel)', () => {
    const { container, getByTestId } = renderWithProviders(<RfmSummaryPanel rfm={RFM} active={ALL} />)
    const grid = getByTestId('segment-grid')
    expect(grid.querySelectorAll('[data-card]').length).toBe(RFM.segments.length)
    expect(container.querySelectorAll('[data-card]').length).toBe(RFM.segments.length)
    expect(getComputedStyle(grid).gridTemplateColumns).toBe('repeat(auto-fit, minmax(min(100%, 190px), 1fr))')
  })
  it('en: bentuk jamak pelanggan 0/1/2', () => {
    const one = { ...RFM, totalCustomers: 1, segments: [{ ...RFM.segments[0], customers: 1 }] }
    const { getAllByText, rerender } = renderWithLang(<><RfmSummaryTotals rfm={one} /><RfmSummaryPanel rfm={one} active={new Set(['Champions'])} /></>, 'en')
    expect(getAllByText('1 customer').length).toBe(2) // header + kartu
    cleanup()
    const two = { ...RFM, totalCustomers: 2, segments: [{ ...RFM.segments[0], customers: 2 }] }
    const r2 = renderWithLang(<><RfmSummaryTotals rfm={two} /><RfmSummaryPanel rfm={two} active={new Set(['Champions'])} /></>, 'en')
    expect(r2.getAllByText('2 customers').length).toBe(2)
    cleanup()
    const zero = { ...RFM, totalCustomers: 0, segments: [{ ...RFM.segments[0], customers: 0 }] }
    const r0 = renderWithLang(<><RfmSummaryTotals rfm={zero} /><RfmSummaryPanel rfm={zero} active={new Set(['Champions'])} /></>, 'en')
    expect(r0.getAllByText('0 customers').length).toBe(2)
    void rerender
  })
})
