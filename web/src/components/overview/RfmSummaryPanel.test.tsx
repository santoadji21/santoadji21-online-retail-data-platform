import { cleanup, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderWithProviders } from '../../test/helpers'
import { RfmSummaryPanel } from './RfmSummaryPanel'
import { ALL, RFM } from './rfmFixture'

afterEach(cleanup)

describe('RfmSummaryPanel', () => {
  it('header, kartu per segmen, catatan tetap dengan tanggal acuan', () => {
    const { container, getByText } = renderWithProviders(<RfmSummaryPanel rfm={RFM} active={ALL} />)
    expect(getByText('£1,00M')).toBeInTheDocument()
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
  it('jumlah pelanggan memakai pemisah ribuan', () => {
    const rfm = { ...RFM, segments: [{ ...RFM.segments[0], customers: 1234 }] }
    const { container } = renderWithProviders(<RfmSummaryPanel rfm={rfm} active={new Set(['Champions'])} />)
    expect(container.textContent).toContain('1.234 plg')
  })
})
