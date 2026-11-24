import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFiltersStore } from '../../state/filters'
import { renderWithProviders } from '../../test/helpers'
import { FilterBarV4 } from './FilterBarV4'

const OPTIONS = ['France', 'Germany', 'United Kingdom']
const base = { min: '2009-12-01', max: '2011-12-09', countryOptions: OPTIONS, activeSegments: new Set(['Champions']), onToggleSegment: () => {}, onResetSegments: () => {} }

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  useFiltersStore.getState().reset()
})
afterEach(cleanup)

describe('FilterBarV4', () => {
  it('grain: tiga tombol, mengubah store', async () => {
    renderWithProviders(<FilterBarV4 {...base} />)
    const group = screen.getByRole('group', { name: 'Granularitas' })
    expect(group.querySelectorAll('button')).toHaveLength(3)
    await userEvent.click(screen.getByRole('button', { name: 'Kuartal' }))
    expect(useFiltersStore.getState().grain).toBe('QUARTER')
  })
  it('menu negara: cari, centang, badge, tidak ditemukan, Selesai', async () => {
    renderWithProviders(<FilterBarV4 {...base} />)
    const trigger = screen.getByRole('button', { name: /Negara/ })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveTextContent('Semua')
    await userEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await userEvent.type(screen.getByPlaceholderText('Cari negara…'), 'ger')
    expect(screen.queryByRole('checkbox', { name: /France/ })).toBeNull()
    await userEvent.click(screen.getByRole('checkbox', { name: /Germany/ }))
    expect(useFiltersStore.getState().countries).toEqual(['Germany'])
    expect(trigger).toHaveTextContent('1')
    await userEvent.clear(screen.getByPlaceholderText('Cari negara…'))
    await userEvent.type(screen.getByPlaceholderText('Cari negara…'), 'zzz')
    expect(screen.getByText('Negara tidak ditemukan')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Selesai' }))
    expect(screen.queryByPlaceholderText('Cari negara…')).toBeNull()
  })
  it('centang kedua kali melepas; Escape dan klik luar menutup', async () => {
    useFiltersStore.getState().set({ countries: ['France', 'Atlantis'] })
    renderWithProviders(<><FilterBarV4 {...base} /><p>luar</p></>)
    await userEvent.click(screen.getByRole('button', { name: /Negara/ }))
    expect(screen.getByRole('checkbox', { name: /Atlantis/ })).toBeChecked() // pilihan di luar opsi tetap tampil
    await userEvent.click(screen.getByRole('checkbox', { name: /France/ }))
    expect(useFiltersStore.getState().countries).toEqual(['Atlantis'])
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByPlaceholderText('Cari negara…')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /Negara/ }))
    await userEvent.click(screen.getByText('luar'))
    expect(screen.queryByPlaceholderText('Cari negara…')).toBeNull()
  })
  it('chip segmen memanggil callback dan nonaktif tampil via aria-pressed', async () => {
    const onToggle = vi.fn()
    renderWithProviders(<FilterBarV4 {...base} onToggleSegment={onToggle} />)
    expect(screen.getByRole('button', { name: 'Champions' })).toHaveAttribute('aria-pressed', 'true')
    const lost = screen.getByRole('button', { name: 'Hilang' })
    expect(lost).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(lost)
    expect(onToggle).toHaveBeenCalledWith('Lost')
  })
  it('toggle bandingkan tahun lalu punya helper 364 hari', async () => {
    renderWithProviders(<FilterBarV4 {...base} />)
    const toggle = screen.getByRole('checkbox', { name: 'Bandingkan tahun lalu' })
    expect(toggle).toBeChecked() // default aktif
    await userEvent.click(toggle)
    expect(useFiltersStore.getState().compareLastYear).toBe(false)
    expect(screen.getByText(/geseran 364 hari/)).toBeInTheDocument()
  })
  it('Atur ulang mengosongkan store dan memanggil onResetSegments', async () => {
    const onReset = vi.fn()
    useFiltersStore.getState().set({ countries: ['France'], grain: 'YEAR' })
    renderWithProviders(<FilterBarV4 {...base} onResetSegments={onReset} />)
    await userEvent.click(screen.getByRole('button', { name: 'Atur ulang' }))
    expect(useFiltersStore.getState().countries).toEqual([])
    expect(useFiltersStore.getState().grain).toBe('MONTH')
    expect(onReset).toHaveBeenCalled()
    expect(within(document.body).getByRole('button', { name: /Negara/ })).toHaveTextContent('Semua')
  })
  it('kontrol langsung di kanvas: tanpa kartu putih/bayangan pembungkus', () => {
    renderWithProviders(<FilterBarV4 {...base} />)
    const bar = screen.getByTestId('filter-bar')
    const cs = getComputedStyle(bar)
    expect(cs.boxShadow).not.toMatch(/\d+px/) // tanpa bayangan nyata (jsdom mengembalikan "currentcolor none")
    expect(cs.backgroundColor === '' || cs.backgroundColor === 'transparent' || cs.backgroundColor === 'rgba(0, 0, 0, 0)').toBe(true)
  })
  it('caption "RFM" mendahului chip segmen dan pemisah "–" di antara dua tanggal', () => {
    renderWithProviders(<FilterBarV4 {...base} />)
    const group = screen.getByRole('group', { name: 'Segmen RFM' })
    expect(within(group).getByText('RFM')).toBeInTheDocument()
    expect(group.firstElementChild?.textContent).toBe('RFM')
    expect(screen.getByTestId('filter-bar').textContent).toContain('–')
  })
})
