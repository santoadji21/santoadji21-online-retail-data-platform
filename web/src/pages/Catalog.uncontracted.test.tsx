import { cleanup, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/helpers'
import { Catalog } from './Catalog'

// Semua tabel gold kini punya kontrak, jadi jalur "tabel gold tanpa kontrak" dites dengan katalog tiruan yang masih memuatnya.
vi.mock('../catalog/catalog', async (orig) => ({
  ...(await orig<typeof import('../catalog/catalog')>()),
  UNCONTRACTED_GOLD: [{ name: 'gold_fixture', description: 'Tabel gold contoh tanpa kontrak.' }],
}))

afterEach(cleanup)

describe('Katalog Data: tabel gold tanpa kontrak (katalog tiruan)', () => {
  it('daftar menandai tabel gold tanpa kontrak dan pil ringkasan menghitungnya', () => {
    renderWithProviders(<MemoryRouter initialEntries={['/catalog']}><Catalog /></MemoryRouter>, 'id')
    expect(screen.getByTestId('catalog-summary')).toHaveTextContent('1 tabel gold tanpa kontrak')
    expect(screen.getByRole('button', { name: /gold_fixture.*tanpa kontrak ODCS/ })).toBeInTheDocument()
  })

  it('detail: pil dan kotak catatan, tanpa tabel kolom', () => {
    renderWithProviders(<MemoryRouter initialEntries={['/catalog?table=gold_fixture']}><Catalog /></MemoryRouter>, 'id')
    const d = screen.getByTestId('table-detail')
    expect(d).toHaveTextContent('tanpa kontrak ODCS')
    expect(d).toHaveTextContent('belum punya kontrak ODCS')
    expect(within(d).queryByRole('table')).not.toBeInTheDocument()
  })
})
