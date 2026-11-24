import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/helpers'
import { CountryMenu } from './CountryMenu'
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

describe('FilterBarV4 chip segmen', () => {
  it('chip RFM berupa <button type="button">', () => {
    renderWithProviders(<FilterBarV4 min="2009-12-01" max="2011-12-09" countryOptions={OPTIONS} activeSegments={new Set()} onToggleSegment={() => {}} onResetSegments={() => {}} />)
    const chips = screen.getByRole('group', { name: 'Segmen RFM' }).querySelectorAll('button')
    expect(chips.length).toBeGreaterThan(0)
    chips.forEach((b) => expect(b).toHaveAttribute('type', 'button'))
  })
})
