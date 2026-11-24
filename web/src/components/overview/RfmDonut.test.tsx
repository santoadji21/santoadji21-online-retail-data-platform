import { act, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderWithLang, renderWithProviders } from '../../test/helpers'
import { RFM_SEGMENTS } from '../../lib/rfm'
import { useLangStore } from '../../i18n'
import { arcGap, RfmDonut } from './RfmDonut'
import { ALL, RFM } from './rfmFixture'

afterEach(cleanup)
const arcs = (c: HTMLElement) => [...c.querySelectorAll('[data-arc]')]
const sum = (c: HTMLElement) => arcs(c).reduce((s, a) => s + Number(a.getAttribute('data-fraction')), 0)

describe('RfmDonut', () => {
  it('busur segmen aktif berjumlah satu lingkaran penuh, total di tengah', () => {
    const { container, getByText, getAllByText } = renderWithProviders(<RfmDonut rfm={RFM} active={ALL} />)
    expect(arcs(container)).toHaveLength(4)
    expect(sum(container)).toBeCloseTo(1, 6)
    expect(getByText('Total Pelanggan')).toBeInTheDocument()
    expect(getByText('1.000')).toBeInTheDocument()
    expect(arcs(container)[0].getAttribute('stroke')).toBe('var(--chakra-colors-rfm-champions)')
    expect(getAllByText('20,0%')).toHaveLength(2)
    expect(getByText('30,0%', { selector: '[data-legend="Loyal Customers"] p' })).toBeInTheDocument()
  })
  it('cincin dalam titik-titik (r=66, tebal 6, token border.subtle) ada dan aria-hidden', () => {
    const { container } = renderWithProviders(<RfmDonut rfm={RFM} active={ALL} />)
    const ring = container.querySelector('circle[data-ring="dotted"]') as SVGCircleElement
    expect(ring).not.toBeNull()
    expect(ring.getAttribute('r')).toBe('66')
    expect(ring.getAttribute('stroke-width')).toBe('6')
    expect(ring.getAttribute('stroke-dasharray')).toBe('2 5.2')
    expect(ring.getAttribute('stroke')).toBe('var(--chakra-colors-border-subtle)')
    expect(ring.getAttribute('aria-hidden')).toBe('true')
    expect(ring.hasAttribute('data-arc')).toBe(false)
  })
  it('satu segmen nonaktif mengubah total dan persen; legenda redup dengan "–"', () => {
    const { container, getByText, getAllByText } = renderWithProviders(<RfmDonut rfm={RFM} active={new Set(['Champions', 'Loyal Customers', 'At Risk'])} />)
    expect(getByText('800')).toBeInTheDocument()
    expect(getByText('25,0%')).toBeInTheDocument()
    expect(getAllByText('37,5%')).toHaveLength(2)
    expect(arcs(container)).toHaveLength(3)
    expect(sum(container)).toBeCloseTo(1, 6)
    const row = container.querySelector('[data-legend="Lost"]') as HTMLElement
    expect(row.textContent).toContain('–')
    expect(getComputedStyle(row).opacity).toBe('0.35')
  })
  it('semua mati: pesan kosong tanpa NaN', () => {
    const { container, getByText } = renderWithProviders(<RfmDonut rfm={RFM} active={new Set()} />)
    expect(getByText('Tidak ada segmen dipilih')).toBeInTheDocument()
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/)
  })
  it('segmen tak dikenal tidak crash: token netral dan nama mentah', () => {
    const rfm = { ...RFM, segments: [...RFM.segments, { segment: 'Baru X', customers: 100, revenue: '1.00', revenueSharePct: 0, revenuePerCustomer: '0.01' }] }
    const { container, getByText } = renderWithProviders(<RfmDonut rfm={rfm} active={new Set([...ALL, 'Baru X'])} />)
    expect(getByText('Baru X')).toBeInTheDocument()
    expect(container.querySelector('[data-arc="Baru X"]')?.getAttribute('stroke')).toBe('var(--chakra-colors-bg-subtle)')
  })
  it('At Risk memakai variabel kebab-case yang valid', () => {
    const rfm = { ...RFM, segments: RFM_SEGMENTS.map((s) => ({ segment: s.name, customers: 10, revenue: '1.00', revenueSharePct: 1, revenuePerCustomer: '0.10' })) }
    const { container } = renderWithProviders(<RfmDonut rfm={rfm} active={new Set(RFM_SEGMENTS.map((s) => s.name))} />)
    expect(container.querySelector('[data-arc="At Risk"]')?.getAttribute('stroke')).toBe('var(--chakra-colors-rfm-at-risk)')
  })
  it('celah per busur dibatasi 25% panjang busur; busur besar tetap memakai celah penuh', () => {
    const C = 2 * Math.PI * 70
    const rfm = { ...RFM, segments: RFM.segments.map((s, i) => ({ ...s, customers: [920, 40, 40, 0][i] ?? 0 })) }
    const { container } = renderWithProviders(<RfmDonut rfm={rfm} active={new Set(rfm.segments.filter((s) => s.customers > 0).map((s) => s.segment))} />)
    const list = arcs(container)
    expect(list.length).toBe(3)
    for (const a of list) {
      const arcLen = Number(a.getAttribute('data-fraction')) * C
      const gap = Number(a.getAttribute('data-gap'))
      const len = Number(a.getAttribute('data-len'))
      expect(gap).toBeLessThanOrEqual(arcLen * 0.25 + 1e-9)
      expect(len + gap).toBeCloseTo(arcLen, 6)
      expect(len).toBeGreaterThan(0)
    }
    expect(Number(list[0].getAttribute('data-gap'))).toBe(30)
    expect(Number(list[1].getAttribute('data-gap'))).toBeCloseTo(0.04 * C * 0.25, 6)
    expect(arcGap(1000)).toBe(30)
  })
  it('legenda di bawah donat, label penuh tanpa ellipsis', () => {
    const { container } = renderWithProviders(<RfmDonut rfm={RFM} active={ALL} />)
    const svg = container.querySelector('svg') as SVGElement
    const row = container.querySelector('[data-legend="Champions"]') as HTMLElement
    expect(svg.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const root = container.firstElementChild as HTMLElement
    expect(getComputedStyle(root).flexDirection).toBe('column')
    for (const el of container.querySelectorAll('[data-legend] p')) {
      const cs = getComputedStyle(el)
      expect(cs.textOverflow).not.toBe('ellipsis')
      expect(cs.overflow).not.toBe('hidden')
    }
  })
  it('en: total, legenda, persen, dan aria-label berbahasa Inggris', () => {
    const { container, getByText, getByRole } = renderWithLang(<RfmDonut rfm={RFM} active={ALL} />, 'en')
    expect(getByText('Total Customers')).toBeInTheDocument()
    expect(getByText('1,000')).toBeInTheDocument()
    expect(getByRole('img', { name: 'RFM segment donut' })).toBeInTheDocument()
    expect(getByText('30.0%', { selector: '[data-legend="Loyal Customers"] p' })).toBeInTheDocument()
    expect(container.querySelector('[data-legend="Loyal Customers"]')?.textContent).toContain('Loyal customers')
    expect(container.querySelector('[data-legend="At Risk"]')?.textContent).toContain('At risk')
  })
  it('en: kosong dan ganti bahasa saat berjalan', () => {
    const { getByText } = renderWithProviders(<RfmDonut rfm={RFM} active={new Set()} />)
    expect(getByText('Tidak ada segmen dipilih')).toBeInTheDocument()
    act(() => useLangStore.getState().setLang('en'))
    expect(getByText('No segments selected')).toBeInTheDocument()
  })
})
