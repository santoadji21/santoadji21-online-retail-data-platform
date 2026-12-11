import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { CATALOG_TABLES, UNCONTRACTED_GOLD } from '../catalog/catalog'
import { renderWithProviders } from '../test/helpers'
import { Catalog } from './Catalog'
import type { Lang } from '../i18n'

const show = (url = '/catalog', lang: Lang = 'id') =>
  renderWithProviders(<MemoryRouter initialEntries={[url]}><Catalog /></MemoryRouter>, lang)

afterEach(cleanup)

describe('data katalog bangkitan', () => {
  it('jumlah tabel bersertifikat = jumlah berkas kontrak, dan tiap kontrak punya kolom', () => {
    const files = readdirSync(resolve(__dirname, '../../../contracts')).filter((f) => f.endsWith('.odcs.yaml'))
    expect(files.length).toBeGreaterThanOrEqual(25)
    expect(CATALOG_TABLES).toHaveLength(files.length)
    for (const tb of CATALOG_TABLES) expect(tb.columns.length, tb.name).toBeGreaterThanOrEqual(1)
  })
  it('sales_raw di bronze, quarantine dan silver_sales di silver, tabel lain gold', () => {
    const byLayer = (l: string) => CATALOG_TABLES.filter((x) => x.layer === l).map((x) => x.name).sort()
    expect(byLayer('bronze')).toEqual(['sales_raw'])
    expect(byLayer('silver')).toEqual(['quarantine', 'silver_sales'])
    expect(byLayer('gold')).toHaveLength(CATALOG_TABLES.length - 3)
  })
  it('bronze dan silver tampil sebagai grup sendiri, silver_sales tetap terbuka bawaan', () => {
    show()
    expect(screen.getByRole('region', { name: 'Lapisan bronze' })).toHaveTextContent('sales_raw')
    expect(screen.getByRole('region', { name: 'Lapisan silver' })).toHaveTextContent('quarantine')
    expect(screen.getByTestId('table-detail')).toHaveTextContent('silver_sales')
  })
  it('mart tanpa kontrak tidak tumpang tindih dengan yang bersertifikat', () => {
    const names = new Set(CATALOG_TABLES.map((x) => x.name))
    for (const m of UNCONTRACTED_GOLD) expect(names.has(m.name), m.name).toBe(false)
  })
})

describe('halaman Katalog Data', () => {
  it('judul, ringkasan, strip alur, dan daftar terkelompok', () => {
    show()
    expect(screen.getByRole('heading', { level: 1, name: 'Katalog Data' })).toBeInTheDocument()
    expect(screen.getByTestId('catalog-summary')).toHaveTextContent(`${CATALOG_TABLES.length} tabel bersertifikat kontrak ODCS`)
    expect(within(screen.getByTestId('layer-flow')).getAllByRole('listitem').length).toBeGreaterThanOrEqual(5)
    expect(screen.getByRole('region', { name: 'Lapisan silver' })).toHaveTextContent('silver_sales')
    expect(screen.queryByRole('region', { name: 'Tabel gold tanpa kontrak ODCS' })).toBeNull() // tidak ada lagi tabel gold tanpa kontrak
    // Tanpa ?table=, tabel teratas (silver_sales) terbuka; nama tak dikenal tetap menampilkan ajakan memilih.
    expect(screen.getByTestId('table-detail')).toHaveTextContent('silver_sales')
    expect(screen.queryByText(/Pilih tabel di daftar/)).toBeNull()
  })

  it('?table= memilih tabel dan menampilkan kolom serta versi', () => {
    show('/catalog?table=country_retention')
    const d = screen.getByTestId('table-detail')
    expect(within(d).getByRole('heading', { level: 2, name: 'country_retention' })).toBeInTheDocument()
    expect(within(d).getByRole('table', { name: 'Kolom country_retention' })).toHaveTextContent('repeat_rate_pct')
    expect(d).toHaveTextContent('2.0.0') // versi mayor naik: rename medallion adalah breaking change
    expect(within(d).getByRole('table', { name: 'Aturan kualitas country_retention' })).toBeInTheDocument()
  })

  it('tombol Export ada di panel kolom tabel terpilih dan aktif', () => {
    show('/catalog?table=country_retention')
    expect(within(screen.getByTestId('table-detail')).getByRole('button', { name: 'Export tabel ini' })).toBeEnabled()
  })

  it('mengklik tabel mengubah pilihan', async () => {
    show()
    await userEvent.click(screen.getByRole('button', { name: 'fact_sales' }))
    expect(within(screen.getByTestId('table-detail')).getByRole('heading', { level: 2 })).toHaveTextContent('fact_sales')
  })

  it('dim_product kini bersertifikat kontrak', () => {
    show('/catalog?table=dim_product')
    expect(screen.getByTestId('table-detail')).toHaveTextContent('bersertifikat ODCS')
  })

  it('pencarian menyaring menurut nama tabel dan nama kolom, dan kosong menampilkan pesan', async () => {
    show()
    const box = screen.getByRole('searchbox', { name: 'Cari tabel atau kolom' })
    await userEvent.type(box, 'repeat_rate_pct')
    expect(screen.getByRole('button', { name: 'country_retention' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'fact_sales' })).not.toBeInTheDocument()
    await userEvent.clear(box)
    await userEvent.type(box, 'zzzz-tidak-ada')
    expect(screen.getByText(/Tidak ada tabel atau kolom yang cocok/)).toBeInTheDocument()
  })

  it('bahasa Inggris', () => {
    show('/catalog?table=country_retention', 'en')
    expect(screen.getByRole('heading', { level: 1, name: 'Data Catalog' })).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Search tables or columns' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Gold layer' })).toBeInTheDocument()
    expect(screen.getByTestId('table-detail')).toHaveTextContent('Contract version')
    expect(screen.getByTestId('table-detail')).toHaveTextContent(/\d+ columns/)
  })
})
