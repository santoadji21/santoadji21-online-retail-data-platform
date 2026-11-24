import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/helpers'
import { CountryMenu, PANEL_WIDTH } from './CountryMenu'
import { FilterBarV4 } from './FilterBarV4'

afterEach(cleanup)
const OPTIONS = ['France', 'Germany']

describe('CountryMenu', () => {
  it('pemicu dan Selesai adalah <button type="button"> sungguhan', async () => {
    renderWithProviders(<CountryMenu options={OPTIONS} selected={[]} onChange={() => {}} />)
    const trigger = screen.getByRole('button', { name: /Negara/ })
    expect(trigger.tagName).toBe('BUTTON')
    expect(trigger).toHaveAttribute('type', 'button')
    await userEvent.click(trigger)
    expect(screen.getByRole('button', { name: 'Selesai' })).toHaveAttribute('type', 'button')
  })
  it('Escape mengembalikan fokus ke pemicu', async () => {
    renderWithProviders(<CountryMenu options={OPTIONS} selected={[]} onChange={() => {}} />)
    const trigger = screen.getByRole('button', { name: /Negara/ })
    await userEvent.click(trigger)
    expect(trigger).not.toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('group', { name: 'Daftar negara' })).toBeNull()
    expect(trigger).toHaveFocus()
  })
  it('Selesai mengembalikan fokus ke pemicu', async () => {
    renderWithProviders(<CountryMenu options={OPTIONS} selected={[]} onChange={() => {}} />)
    const trigger = screen.getByRole('button', { name: /Negara/ })
    await userEvent.click(trigger)
    await userEvent.click(screen.getByRole('button', { name: 'Selesai' }))
    expect(trigger).toHaveFocus()
  })
  it('"france" dari URL dan opsi "France" satu baris, tercentang', async () => {
    renderWithProviders(<CountryMenu options={OPTIONS} selected={['france']} onChange={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: /Negara/ }))
    const boxes = screen.getAllByRole('checkbox')
    expect(boxes).toHaveLength(2)
    expect(screen.getByRole('checkbox', { name: /France/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Germany/ })).not.toBeChecked()
  })
  it('melepas "France" menghapus "france"; pilihan baru memakai ejaan opsi', async () => {
    const onChange = vi.fn()
    renderWithProviders(<CountryMenu options={OPTIONS} selected={['france']} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: /Negara/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: /France/ }))
    expect(onChange).toHaveBeenLastCalledWith([])
    await userEvent.click(screen.getByRole('checkbox', { name: /Germany/ }))
    expect(onChange).toHaveBeenLastCalledWith(['france', 'Germany'])
  })
  it('pilihan di luar opsi tetap tampil', async () => {
    renderWithProviders(<CountryMenu options={OPTIONS} selected={['Spain']} onChange={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: /Negara/ }))
    expect(screen.getByRole('checkbox', { name: /Spain/ })).toBeChecked()
  })
})

describe('FilterBarV4 menu RFM', () => {
  it('pemicu dan Selesai RFM berupa <button type="button">', async () => {
    renderWithProviders(<FilterBarV4 min="2009-12-01" max="2011-12-09" countryOptions={OPTIONS} activeSegments={new Set()} onToggleSegment={() => {}} onResetSegments={() => {}} />)
    const trigger = screen.getByRole('button', { name: /RFM/ })
    expect(trigger).toHaveAttribute('type', 'button')
    await userEvent.click(trigger)
    expect(screen.getByRole('button', { name: 'Selesai' })).toHaveAttribute('type', 'button')
  })
})

describe('CountryMenu (desain ulang)', () => {
  const open = async () => userEvent.click(screen.getByRole('button', { name: /Negara|Countries/ }))

  it('Hapus pilihan menulis daftar kosong; tidak tampil bila belum ada pilihan', async () => {
    const onChange = vi.fn()
    renderWithProviders(<CountryMenu options={OPTIONS} selected={['France']} onChange={onChange} />)
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Hapus pilihan' }))
    expect(onChange).toHaveBeenLastCalledWith([])
    cleanup()
    renderWithProviders(<CountryMenu options={OPTIONS} selected={[]} onChange={onChange} />)
    await open()
    expect(screen.queryByRole('button', { name: 'Hapus pilihan' })).toBeNull()
  })

  it('jumlah di footer: id dan en, jamak, "Semua negara" bila kosong', async () => {
    renderWithProviders(<CountryMenu options={OPTIONS} selected={[]} onChange={() => {}} />)
    await open()
    expect(screen.getByText('Semua negara')).toBeInTheDocument()
    cleanup()
    renderWithProviders(<CountryMenu options={OPTIONS} selected={['France', 'Germany']} onChange={() => {}} />)
    await open()
    expect(screen.getByText('2 dipilih')).toBeInTheDocument()
    cleanup()
    renderWithProviders(<CountryMenu options={OPTIONS} selected={['France']} onChange={() => {}} />, 'en')
    await open()
    expect(screen.getByText('1 selected')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear selection' })).toBeInTheDocument()
    cleanup()
    renderWithProviders(<CountryMenu options={OPTIONS} selected={[]} onChange={() => {}} />, 'en')
    await open()
    expect(screen.getByText('All countries')).toBeInTheDocument()
  })

  it('kotak centang asli tetap <input type="checkbox">; baris terpilih ditandai data-selected', async () => {
    renderWithProviders(<CountryMenu options={OPTIONS} selected={['Germany']} onChange={() => {}} />)
    await open()
    const de = screen.getByRole('checkbox', { name: /Germany/ })
    const fr = screen.getByRole('checkbox', { name: /France/ })
    expect(de.tagName).toBe('INPUT')
    expect(de).toHaveAttribute('type', 'checkbox')
    expect(de).toBeChecked()
    expect(fr).not.toBeChecked()
    expect(de.closest('label')).toHaveAttribute('data-selected')
    expect(fr.closest('label')).not.toHaveAttribute('data-selected')
  })

  it('urutan Tab: cari -> baris -> Hapus pilihan -> Selesai; Spasi mencentang', async () => {
    const onChange = vi.fn()
    renderWithProviders(<CountryMenu options={OPTIONS} selected={['France']} onChange={onChange} />)
    await open()
    expect(screen.getByRole('textbox', { name: 'Cari negara' })).toHaveFocus()
    await userEvent.tab()
    expect(screen.getByRole('checkbox', { name: /France/ })).toHaveFocus()
    await userEvent.tab()
    expect(screen.getByRole('checkbox', { name: /Germany/ })).toHaveFocus()
    await userEvent.keyboard(' ')
    expect(onChange).toHaveBeenLastCalledWith(['France', 'Germany'])
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'Hapus pilihan' })).toHaveFocus()
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'Selesai' })).toHaveFocus()
  })

  it('lebar panel tidak melewati layar 390 px', async () => {
    renderWithProviders(<CountryMenu options={OPTIONS} selected={[]} onChange={() => {}} />)
    await open()
    const panel = screen.getByTestId('country-panel')
    expect(panel.style.width).toMatch(/min\(.*100vw.*320px\)/)
    expect(PANEL_WIDTH).toBe('min(calc(100vw - 32px), 320px)')
  })

  it('di layar 390 px panel digeser ke kiri agar tepi kanannya tetap 16 px dari layar', async () => {
    const w = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 157, right: 250, top: 0, bottom: 36, width: 93, height: 36, x: 157, y: 0, toJSON: () => ({}) })
    try {
      renderWithProviders(<CountryMenu options={OPTIONS} selected={[]} onChange={() => {}} />)
      await open()
      // 157 + 320 - (390 - 16) = 103
      expect(screen.getByTestId('country-panel').style.left).toBe('-103px')
    } finally {
      spy.mockRestore()
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: w })
    }
  })
})
