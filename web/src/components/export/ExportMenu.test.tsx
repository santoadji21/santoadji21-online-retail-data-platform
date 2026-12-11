import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/helpers'
import type { ExportTable } from '../../lib/export/types'
import { ExportMenu } from './ExportMenu'

const downloadBlob = vi.fn()
vi.mock('../../lib/export/download', () => ({ downloadBlob: (...a: unknown[]) => downloadBlob(...a) }))
vi.mock('../../lib/export/xlsx', () => ({ xlsxBlob: vi.fn(async () => new Blob(['x'])) }))
const snapshotPdfBlob = vi.fn(async (..._a: unknown[]) => new Blob(['v']))
vi.mock('../../lib/export/snapshotPdf', () => ({ snapshotPdfBlob: (...a: unknown[]) => snapshotPdfBlob(...a) }))
const pdfBlob = vi.fn(async (..._a: unknown[]) => new Blob(['p']))
vi.mock('../../lib/export/pdf', () => ({ pdfBlob: (...a: unknown[]) => pdfBlob(...a) }))

const table: ExportTable = {
  title: 'Produk',
  filename: 'retail-produk-2011-01-01_2011-11-30',
  meta: [],
  columns: [{ key: 'a', header: 'Nama', type: 'text' }],
  rows: [{ a: 'Mug' }],
}

afterEach(() => {
  cleanup()
  downloadBlob.mockClear()
  pdfBlob.mockClear()
  snapshotPdfBlob.mockClear()
})

const open = async (name: RegExp) => {
  await userEvent.click(screen.getByRole('button', { name }))
}

describe('ExportMenu', () => {
  it('menu menampilkan tiga format (id)', async () => {
    renderWithProviders(<ExportMenu getTable={() => table} />)
    await open(/Ekspor tabel ini/)
    expect(await screen.findByRole('menuitem', { name: 'CSV' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Excel (.xlsx)' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'PDF (tabel)' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'PDF (tampilan halaman)' })).toBeInTheDocument()
  })
  it('teks menu mengikuti bahasa (en)', async () => {
    renderWithProviders(<ExportMenu getTable={() => table} />, 'en')
    expect(screen.getByRole('button', { name: 'Export this table' })).toHaveTextContent('Export')
  })
  it('CSV: mengunduh berkas bernama <filename>.csv', async () => {
    renderWithProviders(<ExportMenu getTable={() => table} />)
    await open(/Ekspor tabel ini/)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'CSV' }))
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledOnce())
    expect(downloadBlob.mock.calls[0][1]).toBe('retail-produk-2011-01-01_2011-11-30.csv')
    expect(downloadBlob.mock.calls[0][0]).toBeInstanceOf(Blob)
  })
  it('Excel dan PDF: ekstensi xlsx dan pdf; PDF menerima bahasa dan label halaman', async () => {
    renderWithProviders(<ExportMenu getTable={() => table} />)
    await open(/Ekspor tabel ini/)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Excel (.xlsx)' }))
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledOnce())
    expect(downloadBlob.mock.calls[0][1]).toMatch(/\.xlsx$/)
    await open(/Ekspor tabel ini/)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'PDF (tabel)' }))
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(2))
    expect(downloadBlob.mock.calls[1][1]).toMatch(/\.pdf$/)
    const opts = pdfBlob.mock.calls[0][1] as { lang: string; labels: { page: (n: number, t: number) => string } }
    expect(opts.lang).toBe('id')
    expect(opts.labels.page(2, 5)).toBe('Halaman 2 dari 5')
  })
  it('PDF tampilan halaman: menangkap elemen yang diberikan dan mengunduh <filename>-tampilan.pdf', async () => {
    const el = document.createElement('div')
    renderWithProviders(<ExportMenu getTable={() => table} getSnapshotElement={() => el} />)
    await open(/Ekspor tabel ini/)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'PDF (tampilan halaman)' }))
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledOnce())
    expect(downloadBlob.mock.calls[0][1]).toBe('retail-produk-2011-01-01_2011-11-30-tampilan.pdf')
    const [elArg, opts] = snapshotPdfBlob.mock.calls[0] as [HTMLElement, { title: string; lang: string }]
    expect(elArg).toBe(el)
    expect(opts).toMatchObject({ title: 'Produk', lang: 'id' })
  })
  it('PDF tampilan halaman: elemen tidak ada -> pesan galat, tidak mengunduh', async () => {
    renderWithProviders(<ExportMenu getTable={() => table} getSnapshotElement={() => null} />)
    await open(/Ekspor tabel ini/)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'PDF (tampilan halaman)' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ekspor gagal')
    expect(downloadBlob).not.toHaveBeenCalled()
  })
  it('nonaktif bila disabled', () => {
    renderWithProviders(<ExportMenu getTable={() => table} disabled />)
    expect(screen.getByRole('button', { name: /Ekspor tabel ini/ })).toBeDisabled()
  })
  it('galat saat membuat berkas: tampilkan pesan, tidak mengunduh', async () => {
    pdfBlob.mockRejectedValueOnce(new Error('boom'))
    renderWithProviders(<ExportMenu getTable={() => table} />)
    await open(/Ekspor tabel ini/)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'PDF (tabel)' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ekspor gagal. Coba lagi.')
    expect(downloadBlob).not.toHaveBeenCalled()
  })
})
