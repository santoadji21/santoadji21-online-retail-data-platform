import { cleanup, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/helpers'
import { Catalog } from './Catalog'

// Semua mart kini punya kontrak, jadi jalur "mart tanpa kontrak" dites dengan katalog tiruan yang masih memuatnya.
vi.mock('../catalog/catalog', async (orig) => ({
  ...(await orig<typeof import('../catalog/catalog')>()),
  UNCONTRACTED_MARTS: [{ name: 'mart_fixture', description: 'Mart contoh tanpa kontrak.' }],
}))

afterEach(cleanup)

describe('Katalog Data: mart tanpa kontrak (katalog tiruan)', () => {
  it('daftar menandai mart tanpa kontrak dan pil ringkasan menghitungnya', () => {
    renderWithProviders(<MemoryRouter initialEntries={['/catalog']}><Catalog /></MemoryRouter>, 'id')
    expect(screen.getByTestId('catalog-summary')).toHaveTextContent('1 mart tanpa kontrak')
    expect(screen.getByRole('button', { name: /mart_fixture.*tanpa kontrak ODCS/ })).toBeInTheDocument()
  })

  it('detail: pil dan kotak catatan, tanpa tabel kolom', () => {
    renderWithProviders(<MemoryRouter initialEntries={['/catalog?table=mart_fixture']}><Catalog /></MemoryRouter>, 'id')
    const d = screen.getByTestId('table-detail')
    expect(d).toHaveTextContent('tanpa kontrak ODCS')
    expect(d).toHaveTextContent('belum punya kontrak ODCS')
    expect(within(d).queryByRole('table')).not.toBeInTheDocument()
  })
})
