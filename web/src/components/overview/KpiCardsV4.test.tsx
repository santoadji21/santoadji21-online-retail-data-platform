import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { colorVar } from '../../lib/tokenVar'
import { renderWithProviders } from '../../test/helpers'
import { KpiCardsV4 } from './KpiCardsV4'
import type { KpisData } from './overviewTypes'

const kpis: KpisData = {
  revenue: '17068582.72', orders: 1000, units: 5000, customers: 5878, avgOrderValue: '425.50',
  dataFrom: '2009-12-01', dataTo: '2011-12-09', isPartial: true,
  yoy: { revenuePct: 12.5, ordersPct: 1, customersPct: -3.2, avgOrderValuePct: null },
}
afterEach(cleanup)

describe('KpiCardsV4', () => {
  it('empat kartu dengan nilai terformat', () => {
    renderWithProviders(<KpiCardsV4 kpis={kpis} championsShare={{ pct: 69 }} />)
    expect(screen.getByText('Total Pelanggan')).toBeInTheDocument()
    expect(screen.getByText('5.878')).toBeInTheDocument()
    expect(screen.getByText('£17,07M')).toBeInTheDocument()
    expect(screen.getByText('£425,50')).toBeInTheDocument()
    expect(screen.getByText('69,0%')).toBeInTheDocument()
    expect(screen.getByText('Pelanggan teridentifikasi, seluruh data, tanpa filter')).toBeInTheDocument()
    expect(screen.getByTestId('kpi-champions').textContent).not.toContain('·')
  })
  it('delta naik, turun, dan null', () => {
    renderWithProviders(<KpiCardsV4 kpis={kpis} championsShare={{ pct: 69 }} />)
    const up = screen.getByLabelText('naik 12,5% dibanding tahun lalu')
    expect(up).toHaveTextContent('▲ 12,5%')
    const down = screen.getByLabelText('turun 3,2% dibanding tahun lalu')
    expect(down).toHaveTextContent('▼ 3,2%')
    const none = screen.getByLabelText('tidak tersedia dibanding tahun lalu')
    expect(none).toHaveTextContent('–')
    expect(none.textContent).not.toMatch(/NaN|0,0/)
    expect(screen.getAllByText('vs tahun lalu')).toHaveLength(3)
  })
  it('Champions null -> "–" tanpa delta; avg null -> tidak tersedia', () => {
    renderWithProviders(<KpiCardsV4 kpis={{ ...kpis, avgOrderValue: null }} championsShare={null} />)
    expect(screen.getByText('tidak tersedia')).toBeInTheDocument()
    expect(screen.getAllByText('vs tahun lalu')).toHaveLength(3)
    expect(screen.getByTestId('kpi-champions')).toHaveTextContent('–')
    expect(screen.getByTestId('kpi-champions')).not.toHaveTextContent('vs tahun lalu')
  })
  it('delta -0,04 dan 0 tampil netral, bukan hijau/merah 0,0%', () => {
    renderWithProviders(<KpiCardsV4 kpis={{ ...kpis, yoy: { ordersPct: null, customersPct: 0, revenuePct: -0.04, avgOrderValuePct: 0.05 } }} championsShare={null} />)
    expect(screen.getAllByLabelText('tidak berubah dibanding tahun lalu')).toHaveLength(2)
    expect(screen.getByLabelText('naik 0,1% dibanding tahun lalu')).toBeInTheDocument()
    expect(screen.queryByLabelText(/turun 0,0%|naik 0,0%/)).toBeNull()
  })
  it('baris delta: label tidak membungkus dan tinggi baris tetap (– maupun delta nyata)', () => {
    renderWithProviders(<KpiCardsV4 kpis={kpis} championsShare={{ pct: 69 }} />)
    const rows = screen.getAllByTestId('kpi-delta')
    expect(rows).toHaveLength(3)
    for (const row of rows) {
      const cs = getComputedStyle(row)
      expect(cs.flexWrap).toBe('wrap')
      expect(cs.minHeight).toBe('24px')
      expect(getComputedStyle(row.querySelector('[data-testid="kpi-delta-label"]')!).whiteSpace).toBe('nowrap')
    }
  })
  it('tiap kartu punya lencana bulat gradien token kpi.icon.N dengan ikon putih', () => {
    const { container } = renderWithProviders(<KpiCardsV4 kpis={kpis} championsShare={{ pct: 69 }} />)
    for (const n of [1, 2, 3, 4]) {
      const badge = container.querySelector(`[data-kpi-icon="${n}"]`) as HTMLElement
      expect(badge, `lencana ${n}`).toBeTruthy()
      expect(badge.style.background).toContain(colorVar(`kpi.icon.${n}.from`))
      expect(badge.style.background).toContain(colorVar(`kpi.icon.${n}.to`))
      expect(badge.querySelector('svg')?.getAttribute('stroke')).toBe('currentColor')
    }
  })
  it('grid KPI satu baris empat kolom di layar lebar (tanpa tinggi paksa); kartu label+ikon atas, nilai tengah, delta bawah', () => {
    const { container } = renderWithProviders(<KpiCardsV4 kpis={kpis} championsShare={{ pct: 69 }} />)
    const grid = screen.getByTestId('kpi-grid')
    expect(grid.style.gridTemplateRows).toBe('')
    expect(getComputedStyle(grid).height).not.toBe('100%')
    const card = container.querySelector('[data-kpi-card="1"]') as HTMLElement
    const cs = getComputedStyle(card)
    expect(cs.flexDirection).toBe('column')
    expect(cs.justifyContent).toBe('space-between')
    const [top, mid, bottom] = [...card.children] as HTMLElement[]
    expect(top.textContent).toContain('Total Pelanggan')
    expect(top.querySelector('[data-kpi-icon]')).toBeTruthy()
    expect(mid.textContent).toBe('5.878')
    expect(bottom.getAttribute('data-kpi-foot')).not.toBeNull()
    expect(bottom.querySelector('[data-testid="kpi-delta"]')).toBeTruthy()
  })
  it('judul tidak membungkus dan blok bawah semua kartu setinggi sama agar nilai sejajar', () => {
    const { container } = renderWithProviders(<KpiCardsV4 kpis={kpis} championsShare={{ pct: 69 }} />)
    const titles = [...container.querySelectorAll('[data-kpi-title]')] as HTMLElement[]
    expect(titles).toHaveLength(4)
    for (const el of titles) {
      expect(getComputedStyle(el).whiteSpace).toBe('nowrap')
      expect(el.getAttribute('title')).toBe(el.textContent)
    }
    const foots = [...container.querySelectorAll('[data-kpi-foot]')] as HTMLElement[]
    expect(foots).toHaveLength(4)
    expect(new Set(foots.map((f) => getComputedStyle(f).minHeight)).size).toBe(1)
  })
})
