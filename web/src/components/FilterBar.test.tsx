import { cleanup, fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFiltersStore } from '../state/filters'
import { renderWithProviders } from '../test/helpers'
import { DateRangePicker } from './DateRangePicker'
import { FilterBar } from './FilterBar'

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  useFiltersStore.getState().reset()
})
afterEach(cleanup)

describe('FilterBar', () => {
  it('toggle grain hanya enam grain terimplementasi dan mengubah store + URL', async () => {
    renderWithProviders(<FilterBar />)
    const group = screen.getByRole('group', { name: 'Granularitas' })
    expect(group.querySelectorAll('button')).toHaveLength(6)
    await userEvent.click(screen.getByRole('button', { name: 'Harian' }))
    expect(useFiltersStore.getState().grain).toBe('DAY')
    expect(window.location.search).toContain('grain=DAY')
    expect(screen.getByRole('button', { name: 'Harian' })).toHaveAttribute('aria-pressed', 'true')
  })
  it('switch Bandingkan tahun lalu', async () => {
    renderWithProviders(<FilterBar />)
    await userEvent.click(screen.getByRole('checkbox', { name: 'Bandingkan tahun lalu' }))
    expect(useFiltersStore.getState().compareLastYear).toBe(true)
    expect(window.location.search).toContain('yoy=1')
  })
  it('negara: tambah lewat Enter, hapus lewat tombol, tanpa duplikat/kosong', async () => {
    renderWithProviders(<FilterBar />)
    const input = screen.getByLabelText('Negara')
    await userEvent.type(input, 'France{Enter}')
    await userEvent.type(input, '  {Enter}')
    await userEvent.type(input, 'France{Enter}')
    expect(useFiltersStore.getState().countries).toEqual(['France'])
    expect(window.location.search).toContain('country=France')
    await userEvent.click(screen.getByRole('button', { name: 'Hapus France' }))
    expect(useFiltersStore.getState().countries).toEqual([])
  })
  it('rentang tanggal menulis ke store dan reset membersihkan', async () => {
    renderWithProviders(<FilterBar />)
    fireEvent.change(screen.getByLabelText('Dari tanggal'), { target: { value: '2010-01-01' } })
    fireEvent.change(screen.getByLabelText('Sampai tanggal'), { target: { value: '2010-03-31' } })
    expect(useFiltersStore.getState().from).toBe('2010-01-01')
    expect(window.location.search).toContain('to=2010-03-31')
    await userEvent.click(screen.getByRole('button', { name: 'Atur ulang filter' }))
    expect(useFiltersStore.getState().from).toBeUndefined()
    expect(window.location.search).toBe('')
  })
})

describe('DateRangePicker', () => {
  const setup = (value = {}) => {
    const onChange = vi.fn()
    renderWithProviders(<DateRangePicker value={value} onChange={onChange} min="2009-12-01" max="2011-12-09" />)
    return onChange
  }
  it('input memakai batas min/max', () => {
    setup()
    expect(screen.getByLabelText('Dari tanggal')).toHaveAttribute('min', '2009-12-01')
    expect(screen.getByLabelText('Sampai tanggal')).toHaveAttribute('max', '2011-12-09')
  })
  it('from > to ditolak dengan pesan, onChange tidak dipanggil', () => {
    const onChange = setup({ to: '2010-01-01' })
    fireEvent.change(screen.getByLabelText('Dari tanggal'), { target: { value: '2010-02-01' } })
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Tanggal mulai tidak boleh setelah tanggal akhir')
  })
  it('di luar batas data ditolak', () => {
    const onChange = setup()
    fireEvent.change(screen.getByLabelText('Dari tanggal'), { target: { value: '2008-01-01' } })
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('di luar rentang data')
  })
  it('hapus rentang memanggil onChange kosong', async () => {
    const onChange = setup({ from: '2010-01-01', to: '2010-02-01' })
    await userEvent.click(screen.getByRole('button', { name: 'Hapus rentang' }))
    expect(onChange).toHaveBeenCalledWith({})
  })
})
