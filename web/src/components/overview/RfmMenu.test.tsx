import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RFM_SEGMENTS } from '../../lib/rfm'
import { renderWithLang, renderWithProviders } from '../../test/helpers'
import { RfmMenu } from './RfmMenu'

afterEach(cleanup)

describe('RfmMenu', () => {
  it('menu RFM: pemicu "Semua", baris bertitik warna, centang memanggil callback, Selesai menutup', async () => {
    const onToggle = vi.fn()
    const all = new Set(RFM_SEGMENTS.map((s) => s.name))
    renderWithProviders(<RfmMenu active={all} onToggle={onToggle} />)
    const trigger = screen.getByRole('button', { name: /RFM/ })
    expect(trigger).toHaveTextContent('Semua')
    expect(screen.queryByRole('checkbox', { name: 'Champions' })).toBeNull()
    await userEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByTestId('rfm-dot')).toHaveLength(6)
    expect(screen.getAllByRole('checkbox')).toHaveLength(6)
    await userEvent.click(screen.getByRole('checkbox', { name: 'Hilang' }))
    expect(onToggle).toHaveBeenCalledWith('Lost')
    await userEvent.click(screen.getByRole('button', { name: 'Selesai' }))
    expect(screen.queryByTestId('rfm-panel')).toBeNull()
  })
  it('menu RFM: "Hapus pilihan" mematikan semua segmen aktif dan tersembunyi bila tidak ada yang aktif; baris punya jarak', async () => {
    const onToggle = vi.fn()
    const some = new Set(['Champions', 'Lost'])
    const { unmount } = renderWithProviders(<RfmMenu active={some} onToggle={onToggle} />)
    await userEvent.click(screen.getByRole('button', { name: /RFM/ }))
    const group = screen.getByRole('group', { name: 'Segmen RFM' })
    expect(getComputedStyle(group).rowGap).not.toBe('')
    expect(getComputedStyle(group).rowGap).not.toBe('normal')
    await userEvent.click(screen.getByRole('button', { name: 'Hapus pilihan' }))
    expect(onToggle).toHaveBeenCalledTimes(2)
    expect(onToggle).toHaveBeenCalledWith('Champions')
    expect(onToggle).toHaveBeenCalledWith('Lost')
    unmount()
    renderWithProviders(<RfmMenu active={new Set()} onToggle={onToggle} />)
    await userEvent.click(screen.getByRole('button', { name: /RFM/ }))
    expect(screen.queryByRole('button', { name: 'Hapus pilihan' })).toBeNull()
  })
  it('menu RFM: pemicu menampilkan "n dari 6"; Escape menutup; centang sesuai activeSegments', async () => {
    renderWithProviders(<RfmMenu active={new Set(['Champions'])} onToggle={() => {}} />)
    const trigger = screen.getByRole('button', { name: /RFM/ })
    expect(trigger).toHaveTextContent('1 dari 6')
    await userEvent.click(trigger)
    expect(screen.getByRole('checkbox', { name: 'Champions' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Hilang' })).not.toBeChecked()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByTestId('rfm-panel')).toBeNull()
  })
  it('menu RFM: tidak ada permintaan jaringan saat membuka dan mencentang', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    renderWithProviders(<RfmMenu active={new Set(['Champions'])} onToggle={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: /RFM/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Hilang' }))
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })
  it('align="right": panel menempel pada tepi kanan pemicu', async () => {
    renderWithProviders(<RfmMenu active={new Set(['Champions'])} onToggle={() => {}} align="right" />)
    await userEvent.click(screen.getByRole('button', { name: /RFM/ }))
    expect(screen.getByTestId('rfm-panel').style.right).toBe('0px')
  })
  it('bahasa Inggris: pemicu "1 of 6" dan baris segmen', async () => {
    renderWithLang(<RfmMenu active={new Set(['Champions'])} onToggle={() => {}} />, 'en')
    expect(screen.getByRole('button', { name: /RFM/ })).toHaveTextContent('1 of 6')
    await userEvent.click(screen.getByRole('button', { name: /RFM/ }))
    expect(screen.getByRole('checkbox', { name: 'Lost' })).toBeInTheDocument()
    expect(screen.getByText('1 of 6', { selector: 'p' })).toBeInTheDocument()
  })
})
