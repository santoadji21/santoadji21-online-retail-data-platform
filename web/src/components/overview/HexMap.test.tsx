import { act, cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithLang, renderWithProviders } from '../../test/helpers'
import { useLangStore } from '../../i18n'
import { buildHexCells } from '../../lib/hex'
import { anchorOf, CALLOUTS, CALLOUT_Y_MAX, CALLOUT_Y_MIN, CARD_H, CARD_W, HexMap, compatible, layoutCallouts, MAP_FRAME_H, segmentsCross } from './HexMap'

vi.mock('world-atlas/countries-110m.json', async () => {
  const { ATLAS_FIXTURE: f } = await import('../../test/atlasFixture')
  return { default: f }
})

afterEach(cleanup)

const ROWS = [
  { country: 'Germany', revenue: '900000.00' },
  { country: 'EIRE', revenue: '40000.50' },
  { country: 'Unspecified', revenue: '1234.00' },
  { country: 'Channel Islands', revenue: '99999999.00' },
]

const fillOf = (c: HTMLElement, name: string) => c.querySelector(`[data-country="${name}"]`)?.getAttribute('fill') ?? ''

describe('HexMap', () => {
  it('menampilkan keadaan memuat lalu peta (atlas dari import dinamis)', async () => {
    const { container } = renderWithProviders(<HexMap rows={ROWS} />)
    expect(screen.getByText('Memuat peta…')).toBeInTheDocument()
    await waitFor(() => expect(container.querySelector('svg')).not.toBeNull())
    expect(screen.queryByText('Memuat peta…')).toBeNull()
  })

  it('negara berdata berwarna color-mix, negara tanpa data memakai map.land', async () => {
    const { container } = renderWithProviders(<HexMap rows={[{ country: 'Germany', revenue: '900000.00' }]} />)
    await waitFor(() => expect(container.querySelector('[data-country="Germany"]')).not.toBeNull())
    expect(fillOf(container, 'Germany')).toMatch(/^color-mix\(in srgb, var\(--chakra-colors-heat-high\) \d+%, var\(--chakra-colors-heat-low\)\)$/)
    expect(fillOf(container, 'Ireland')).toBe('var(--chakra-colors-map-land)')
  })

  it('Unspecified/Channel Islands tidak error, tidak ada di peta dan tidak punya callout', async () => {
    const { container } = renderWithProviders(<HexMap rows={ROWS} />)
    await waitFor(() => expect(container.querySelector('[data-country="Germany"]')).not.toBeNull())
    expect(container.querySelector('[data-country="Unspecified"]')).toBeNull()
    expect(container.querySelector('[data-country="Channel Islands"]')).toBeNull()
    const cards = [...container.querySelectorAll('[data-callout]')].map((e) => e.getAttribute('data-callout'))
    expect(cards).toEqual(['Germany', 'Ireland'])
    expect(fillOf(container, 'Ireland')).toMatch(/^color-mix/)
  })

  it('title per negara berisi nama dan revenue ringkas; callout memakai bendera', async () => {
    const { container } = renderWithProviders(<HexMap rows={ROWS} />)
    await waitFor(() => expect(container.querySelector('[data-country="Germany"]')).not.toBeNull())
    expect(container.querySelector('[data-country="Germany"] title')?.textContent).toBe('Germany · £900K')
    expect(container.querySelector('[data-callout="Ireland"] img')?.getAttribute('src')).toBe('https://flagcdn.com/w40/ie.png')
  })

  it('gagal memuat atlas menampilkan pesan', async () => {
    renderWithProviders(<HexMap rows={ROWS} loadAtlas={() => Promise.reject(new Error('x'))} />)
    expect(await screen.findByText('Peta gagal dimuat')).toBeInTheDocument()
  })

  it('atlas sungguhan: Irlandia dan Belanda (negara kecil) berwarna dan masuk callout', async () => {
    const { readFileSync } = await import('node:fs')
    const real = JSON.parse(readFileSync('node_modules/world-atlas/countries-110m.json', 'utf8'))
    const rows = [
      { country: 'United Kingdom', revenue: '14000000.00' },
      { country: 'EIRE', revenue: '600000.00' },
      { country: 'Netherlands', revenue: '550000.00' },
      { country: 'Germany', revenue: '400000.00' },
      { country: 'Australia', revenue: '10000.00' },
    ]
    const { container } = renderWithProviders(<HexMap rows={rows} loadAtlas={() => Promise.resolve(real)} />)
    await waitFor(() => expect(container.querySelector('[data-country="Ireland"]')).not.toBeNull())
    expect(fillOf(container, 'Ireland')).toMatch(/^color-mix/)
    expect(fillOf(container, 'Netherlands')).toMatch(/^color-mix/)
    const cards = [...container.querySelectorAll('[data-callout]')].map((e) => e.getAttribute('data-callout'))
    expect(cards).toEqual(['United Kingdom', 'Ireland', 'Netherlands', 'Germany', 'Australia'])
  })

  const TOP8 = ['United Kingdom', 'Ireland', 'Netherlands', 'Germany', 'France', 'Australia', 'Spain', 'Switzerland']
  const realLayout = async () => {
    const { readFileSync } = await import('node:fs')
    const real = JSON.parse(readFileSync('node_modules/world-atlas/countries-110m.json', 'utf8'))
    const grid = buildHexCells(real)
    const anchors = TOP8.map((n) => {
      const a = anchorOf(grid.byCountry.get(n)!)
      return { name: n, ax: a.x, ay: a.y }
    })
    return { real, placed: layoutCallouts(anchors) }
  }
  it('8 kartu callout: tidak saling menutupi dan tetap di dalam bingkai terpangkas', async () => {
    const { placed } = await realLayout()
    expect(CALLOUTS).toBe(8)
    expect(placed).toHaveLength(8)
    for (const p of placed) {
      expect(p.cx - CARD_W / 2).toBeGreaterThanOrEqual(0)
      expect(p.cx + CARD_W / 2).toBeLessThanOrEqual(1000)
      expect(p.cy).toBeGreaterThanOrEqual(CALLOUT_Y_MIN)
      expect(p.cy).toBeLessThanOrEqual(CALLOUT_Y_MAX)
    }
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
      const apart = Math.abs(placed[i].cx - placed[j].cx) >= CARD_W || Math.abs(placed[i].cy - placed[j].cy) >= CARD_H
      expect(apart, `${placed[i].name} vs ${placed[j].name}`).toBe(true)
    }
  })
  it('penempatan deterministik dan kartu dekat negaranya tanpa menutupi penanda', async () => {
    const { placed } = await realLayout()
    const again = (await realLayout()).placed
    expect(again).toEqual(placed)
    for (const p of placed) {
      expect(Math.hypot(p.lx - p.ax, p.ly - p.ay), `${p.name} garis pendek`).toBeLessThan(260)
      for (const o of placed) expect(Math.abs(o.ax - p.cx) < CARD_W / 2 && Math.abs(o.ay - p.cy) < CARD_H / 2, `${p.name} menutupi penanda ${o.name}`).toBe(false)
    }
  })
  it('urutan peringkat berbeda tetap menghasilkan tata letak sah (tanpa tumpang tindih/persilangan)', async () => {
    const { readFileSync } = await import('node:fs')
    const grid = buildHexCells(JSON.parse(readFileSync('node_modules/world-atlas/countries-110m.json', 'utf8')))
    const mk = (names: string[]) => names.map((n) => { const a = anchorOf(grid.byCountry.get(n)!); return { name: n, ax: a.x, ay: a.y } })
    const orders = [TOP8, [...TOP8].reverse(), ['Netherlands', 'Spain', 'United Kingdom', 'Switzerland', 'Germany', 'Ireland', 'Australia', 'France']]
    for (const o of orders) {
      const pl = layoutCallouts(mk(o))
      for (let i = 0; i < pl.length; i++) for (let j = i + 1; j < pl.length; j++) expect(compatible(pl[i], pl[j]), `${o.join()} ${pl[i].name} vs ${pl[j].name}`).toBe(true)
    }
  })
  it('8 garis callout tidak saling berpotongan dan tidak menembus kartu lain', async () => {
    const { placed } = await realLayout()
    const segs = placed.map((p) => ({ n: p.name, x1: p.ax, y1: p.ay, x2: p.lx, y2: p.ly }))
    for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) expect(segmentsCross(segs[i], segs[j]), `${segs[i].n} x ${segs[j].n}`).toBe(false)
    // Garis tidak boleh memotong tepi mana pun dari kartu negara lain.
    for (const s of segs) for (const o of placed) {
      if (s.n === o.name) continue
      const [l, r, t, b] = [o.cx - CARD_W / 2, o.cx + CARD_W / 2, o.cy - CARD_H / 2, o.cy + CARD_H / 2]
      const edges = [[l, t, r, t], [r, t, r, b], [r, b, l, b], [l, b, l, t]].map(([x1, y1, x2, y2]) => ({ x1, y1, x2, y2 }))
      for (const e of edges) expect(segmentsCross(s, e), `${s.n} menembus kartu ${o.name}`).toBe(false)
    }
  })
  it('atlas sungguhan: tepat 8 negara berpendapatan tertinggi yang punya bentuk atlas dapat callout; sisanya dilewati', async () => {
    const { real } = await realLayout()
    const rows = [
      { country: 'United Kingdom', revenue: '9000000' },
      { country: 'Channel Islands', revenue: '8000000' },
      { country: 'EIRE', revenue: '700000' },
      { country: 'Netherlands', revenue: '600000' },
      { country: 'Germany', revenue: '500000' },
      { country: 'France', revenue: '400000' },
      { country: 'Unspecified', revenue: '390000' },
      { country: 'Spain', revenue: '300000' },
      { country: 'Switzerland', revenue: '200000' },
      { country: 'Australia', revenue: '100000' },
      { country: 'Sweden', revenue: '50000' },
    ]
    const { container } = renderWithProviders(<HexMap rows={rows} loadAtlas={() => Promise.resolve(real)} />)
    await waitFor(() => expect(container.querySelector('[data-callout]')).not.toBeNull())
    const cards = [...container.querySelectorAll('[data-callout]')].map((e) => e.getAttribute('data-callout'))
    expect(cards.sort()).toEqual([...TOP8].sort().map((n) => n))
    expect(cards).not.toContain('Sweden')
  })
  it('lebar sempit: daftar peringkat di bawah peta menggantikan kartu callout', async () => {
    const { real } = await realLayout()
    const rows = TOP8.map((n, i) => ({ country: n === 'Ireland' ? 'EIRE' : n, revenue: String(1000000 - i * 1000) }))
    const orig = globalThis.ResizeObserver
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 390 } as DOMRect)
    globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
    try {
      const { container } = renderWithProviders(<HexMap rows={rows} loadAtlas={() => Promise.resolve(real)} />)
      await waitFor(() => expect(screen.getByTestId('map-ranking')).toBeInTheDocument())
      expect(container.querySelectorAll('[data-callout]')).toHaveLength(0)
      expect(container.querySelectorAll('[data-ranking]')).toHaveLength(8)
      expect(screen.getByLabelText('8 negara dengan revenue tertinggi')).toBeInTheDocument()
    } finally {
      spy.mockRestore()
      globalThis.ResizeObserver = orig
    }
  })
  it('bingkai peta dipangkas: tinggi viewBox tidak lebih dari 440 satuan (rasio <= 1000:440)', async () => {
    const { container } = renderWithProviders(<HexMap rows={ROWS} />)
    await waitFor(() => expect(container.querySelector('svg')).not.toBeNull())
    expect(MAP_FRAME_H).toBeLessThanOrEqual(440)
    expect(container.querySelector('svg')?.getAttribute('viewBox')).toBe(`0 30 1000 ${MAP_FRAME_H}`)
  })
  it('legenda skala warna: Rendah, gradasi token heat, Tinggi (tanpa titik tengah)', async () => {
    const { container } = renderWithProviders(<HexMap rows={ROWS} />)
    await waitFor(() => expect(container.querySelector('svg')).not.toBeNull())
    const legend = screen.getByTestId('map-legend')
    expect(legend).toHaveTextContent('Rendah')
    expect(legend).toHaveTextContent('Tinggi, revenue per negara')
    expect(legend.textContent).not.toContain('·')
    const bar = legend.querySelector('[aria-hidden="true"]') as HTMLElement
    const bg = bar.getAttribute('style') ?? getComputedStyle(bar).backgroundImage
    expect(bg).toContain('--chakra-colors-heat-low')
    expect(bg).toContain('--chakra-colors-heat-high')
    expect(screen.getByTestId('map-frame')).toContainElement(legend)
    expect(legend.outerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/)
  })

  it('en: memuat, legenda, judul SVG, dan label ARIA berbahasa Inggris', async () => {
    const { container } = renderWithLang(<HexMap rows={ROWS} />, 'en')
    expect(screen.getByText('Loading map…')).toBeInTheDocument()
    await waitFor(() => expect(container.querySelector('svg')).not.toBeNull())
    const legend = screen.getByTestId('map-legend')
    expect(legend).toHaveTextContent('Low')
    expect(legend).toHaveTextContent('High, revenue by country')
    expect(legend.textContent).not.toContain('·')
    expect(screen.getByRole('group', { name: 'Hexagon map of revenue by country' })).toBeInTheDocument()
    expect(container.querySelector('[data-country="Germany"] title')?.textContent).toBe('Germany · £900K')
  })

  it('en: pesan gagal memuat', async () => {
    renderWithLang(<HexMap rows={ROWS} loadAtlas={() => Promise.reject(new Error('x'))} />, 'en')
    expect(await screen.findByText('Failed to load the map')).toBeInTheDocument()
  })

  it('ganti bahasa saat berjalan: legenda dan angka callout berganti tanpa remount', async () => {
    const { container } = renderWithProviders(<HexMap rows={[{ country: 'Germany', revenue: '1234567.00' }]} />)
    await waitFor(() => expect(container.querySelector('svg')).not.toBeNull())
    const svg = container.querySelector('svg')
    expect(screen.getByTestId('map-legend')).toHaveTextContent('Rendah')
    expect(container.querySelector('[data-callout="Germany"]')).toHaveTextContent('£1,23M')
    act(() => useLangStore.getState().setLang('en'))
    expect(screen.getByTestId('map-legend')).toHaveTextContent('Low')
    expect(container.querySelector('[data-callout="Germany"]')).toHaveTextContent('£1.23M')
    expect(container.querySelector('svg')).toBe(svg)
  })

  it('ganti bahasa saat berjalan: angka pada <title> sel ikut berganti', async () => {
    const { container } = renderWithProviders(<HexMap rows={[{ country: 'Germany', revenue: '1234567.00' }]} />)
    await waitFor(() => expect(container.querySelector('svg')).not.toBeNull())
    expect(container.querySelector('[data-country="Germany"] title')?.textContent).toBe('Germany · £1,23M')
    act(() => useLangStore.getState().setLang('en'))
    expect(container.querySelector('[data-country="Germany"] title')?.textContent).toBe('Germany · £1.23M')
  })
})
