import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { CATALOG_TABLES, UNCONTRACTED_MARTS } from '../catalog/catalog'
import { renderWithProviders } from '../test/helpers'
import { Catalog } from './Catalog'
import type { Lang } from '../i18n'

const show = (url = '/catalog', lang: Lang = 'id') => renderWithProviders(<MemoryRouter initialEntries={[url]}><Catalog /></MemoryRouter>, lang)
afterEach(cleanup)

describe('Katalog Data (redesain)', () => {
  it('dua pil ringkasan: jumlah tabel bersertifikat dan mart tanpa kontrak, angka dari data', () => {
    show()
    const s = screen.getByTestId('catalog-summary')
    expect(s).toHaveTextContent(`${CATALOG_TABLES.length} tabel bersertifikat kontrak ODCS`)
    expect(s).toHaveTextContent(`${UNCONTRACTED_MARTS.length} mart tanpa kontrak`)
  })

  it('daftar tabel: jumlah per grup, penanda tanpa kontrak, dan tabel terpilih ditandai aria-current', async () => {
    show()
    const marts = screen.getByRole('region', { name: 'Lapisan marts' })
    expect(marts).toHaveTextContent(String(CATALOG_TABLES.filter((x) => x.layer === 'marts').length))
    expect(screen.getByRole('button', { name: /dim_product.*tanpa kontrak ODCS/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'fact_sales' })).not.toHaveAttribute('aria-current')
    await userEvent.click(screen.getByRole('button', { name: 'fact_sales' }))
    expect(screen.getByRole('button', { name: 'fact_sales' })).toHaveAttribute('aria-current', 'true')
  })

  it('detail: pil bersertifikat, tujuan dan keterbatasan sebagai kotak, dan kolom opsional ditandai', () => {
    show('/catalog?table=processed_sales')
    const d = screen.getByTestId('table-detail')
    expect(d).toHaveTextContent('bersertifikat ODCS')
    expect(d).toHaveTextContent('Tujuan · ')
    expect(d).toHaveTextContent('Keterbatasan · ')
    const cols = within(d).getByRole('table', { name: 'Kolom processed_sales' })
    expect(within(cols).getAllByText('opsional').length).toBeGreaterThan(0) // description boleh kosong di sumber
    expect(within(cols).getAllByText('wajib').length).toBeGreaterThan(0)
  })

  it('aturan kualitas sebagai kartu tetap berperan tabel dengan baris dan sel', () => {
    show('/catalog?table=processed_sales')
    const rules = screen.getByRole('table', { name: 'Aturan kualitas processed_sales' })
    expect(within(rules).getAllByRole('row').length).toBeGreaterThan(0)
    expect(within(rules).getAllByRole('cell').length).toBeGreaterThan(0)
  })

  it('mart tanpa kontrak: pil dan kotak catatan, tanpa tabel kolom', () => {
    show('/catalog?table=dim_product')
    const d = screen.getByTestId('table-detail')
    expect(d).toHaveTextContent('tanpa kontrak ODCS')
    expect(d).toHaveTextContent('belum punya kontrak ODCS')
    expect(within(d).queryByRole('table')).not.toBeInTheDocument()
  })

  it('strip alur bernomor 1 sampai 6', () => {
    show()
    const flow = screen.getByTestId('layer-flow')
    expect(flow).toHaveTextContent('1raw (CSV)')
    expect(flow).toHaveTextContent('5marts')
    expect(flow).toHaveTextContent('6API')
  })

  it('bahasa Inggris: pil dan label lapisan', () => {
    show('/catalog?table=country_retention', 'en')
    expect(screen.getByTestId('catalog-summary')).toHaveTextContent('marts without a contract')
    expect(screen.getByTestId('table-detail')).toHaveTextContent('ODCS certified')
    expect(screen.getByTestId('table-detail')).toHaveTextContent('marts layer')
  })
})
