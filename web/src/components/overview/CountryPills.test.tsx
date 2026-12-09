import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithLang, renderWithProviders } from '../../test/helpers'
import { CountryPills } from './CountryPills'

afterEach(cleanup)

describe('CountryPills', () => {
  it('tidak merender apa pun bila tidak ada negara terpilih', () => {
    renderWithProviders(<CountryPills selected={[]} onChange={() => {}} />)
    expect(screen.queryByTestId('country-pills')).toBeNull()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('satu pil per negara dengan nama dan tombol hapus bernama jelas', () => {
    renderWithProviders(<CountryPills selected={['United Kingdom', 'EIRE', 'Netherlands']} onChange={() => {}} />)
    const list = screen.getByRole('list', { name: 'Negara terpilih' })
    const items = within(list).getAllByRole('listitem')
    expect(items.map((li) => li.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['United Kingdom', 'EIRE', 'Netherlands'])
    expect(screen.getByRole('button', { name: 'Hapus United Kingdom' })).toHaveAttribute('type', 'button')
    expect(screen.getByRole('button', { name: 'Hapus EIRE' })).toBeInTheDocument()
  })

  it('X menghapus hanya negara itu dan mempertahankan urutan sisanya', async () => {
    const onChange = vi.fn()
    renderWithProviders(<CountryPills selected={['United Kingdom', 'EIRE', 'Netherlands']} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Hapus EIRE' }))
    expect(onChange).toHaveBeenCalledExactlyOnceWith(['United Kingdom', 'Netherlands'])
  })

  it('penghapusan tidak peduli huruf besar/kecil (URL bisa berisi "france")', async () => {
    const onChange = vi.fn()
    renderWithProviders(<CountryPills selected={['france', 'Germany']} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Hapus france' }))
    expect(onChange).toHaveBeenCalledExactlyOnceWith(['Germany'])
  })

  it('"Hapus semua" hanya muncul bila dua negara atau lebih dan mengosongkan pilihan', async () => {
    const onChange = vi.fn()
    renderWithProviders(<CountryPills selected={['France']} onChange={onChange} />)
    expect(screen.queryByRole('button', { name: 'Hapus semua' })).toBeNull()
    cleanup()
    renderWithProviders(<CountryPills selected={['France', 'Spain']} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Hapus semua' }))
    expect(onChange).toHaveBeenCalledExactlyOnceWith([])
  })

  it('label berbahasa Inggris', () => {
    renderWithLang(<CountryPills selected={['France', 'Spain']} onChange={() => {}} />, 'en')
    expect(screen.getByRole('list', { name: 'Selected countries' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove France' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear all' })).toBeInTheDocument()
  })
})
