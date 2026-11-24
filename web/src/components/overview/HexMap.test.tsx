import { act, cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithLang, renderWithProviders } from '../../test/helpers'
import { useLangStore } from '../../i18n'
import { buildHexCells } from '../../lib/hex'
import { anchorOf, clamp, DEFAULT_OFFSET, HexMap, OFFSETS } from './HexMap'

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
    expect(cards).toEqual(['United Kingdom', 'Ireland', 'Netherlands', 'Germany'])
  })

  it('kartu callout negara kecil tidak saling menutupi dan tetap di dalam viewBox', async () => {
    const { readFileSync } = await import('node:fs')
    const grid = buildHexCells(JSON.parse(readFileSync('node_modules/world-atlas/countries-110m.json', 'utf8')))
    const names = Object.keys(OFFSETS)
    const boxes = names.map((n) => {
      const a = anchorOf(grid.byCountry.get(n)!)
      const o = OFFSETS[n] ?? DEFAULT_OFFSET
      return { n, x: clamp(a.x + o.dx, 75, 925), y: clamp(a.y + o.dy, 22, 478) }
    })
    for (let i = 0; i < boxes.length; i++) {
      expect(boxes[i].x - 75).toBeGreaterThanOrEqual(0)
      for (let j = i + 1; j < boxes.length; j++) {
        const apart = Math.abs(boxes[i].x - boxes[j].x) >= 150 || Math.abs(boxes[i].y - boxes[j].y) >= 50
        expect(apart, `${boxes[i].n} vs ${boxes[j].n}`).toBe(true)
      }
    }
  })
  it('legenda skala warna: Rendah, gradasi token heat, Tinggi · revenue per negara', async () => {
    const { container } = renderWithProviders(<HexMap rows={ROWS} />)
    await waitFor(() => expect(container.querySelector('svg')).not.toBeNull())
    const legend = screen.getByTestId('map-legend')
    expect(legend).toHaveTextContent('Rendah')
    expect(legend).toHaveTextContent('Tinggi · revenue per negara')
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
    expect(legend).toHaveTextContent('High · revenue by country')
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
