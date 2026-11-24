import { cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/helpers'
import { HexMap } from './HexMap'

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
})
