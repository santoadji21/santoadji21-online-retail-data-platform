import { cleanup, fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/helpers'
import { DateRangePicker, type DateRange } from './DateRangePicker'

const MIN = '2009-12-01'
const MAX = '2011-12-09'
afterEach(cleanup)

function setup(value: DateRange = {}) {
  const onChange = vi.fn()
  renderWithProviders(<DateRangePicker value={value} onChange={onChange} min={MIN} max={MAX} />)
  return {
    onChange,
    from: screen.getByLabelText('Dari tanggal') as HTMLInputElement,
    to: screen.getByLabelText('Sampai tanggal') as HTMLInputElement,
  }
}
const edit = (el: HTMLInputElement, v: string) => fireEvent.change(el, { target: { value: v } })

describe('DateRangePicker', () => {
  it('tanpa rentang: input menampilkan batas data; keterangan hanya sebagai aria-label (tidak terlihat)', () => {
    const { from, to } = setup()
    expect(from.value).toBe(MIN)
    expect(to.value).toBe(MAX)
    expect(screen.queryByText('Dari tanggal')).toBeNull()
    expect(screen.queryByText('Sampai tanggal')).toBeNull()
  })
  it('"Hapus rentang" hanya tampil bila rentang benar-benar diset, dan mengosongkannya', async () => {
    const { unmount } = renderWithProviders(<DateRangePicker value={{}} onChange={() => {}} min={MIN} max={MAX} />)
    expect(screen.queryByRole('button', { name: 'Hapus rentang' })).toBeNull()
    unmount()
    const { onChange } = setup({ from: '2010-01-01', to: '2010-06-30' })
    await userEvent.click(screen.getByRole('button', { name: 'Hapus rentang' }))
    expect(onChange).toHaveBeenCalledWith({})
  })
  it('mengubah satu tanggal menetapkan keduanya (yang lain memakai batas)', () => {
    const a = setup()
    edit(a.from, '2010-03-01')
    expect(a.onChange).toHaveBeenCalledWith({ from: '2010-03-01', to: MAX })
    cleanup()
    const b = setup()
    edit(b.to, '2010-03-01')
    expect(b.onChange).toHaveBeenCalledWith({ from: MIN, to: '2010-03-01' })
  })
  it('pasangan sama dengan batas penuh dinormalkan kembali ke "tanpa rentang"', () => {
    const { onChange, from } = setup({ from: '2010-01-01', to: MAX })
    edit(from, MIN)
    expect(onChange).toHaveBeenCalledWith({})
  })
  it('from > to: galat tampil dan tidak ada yang dikomit', () => {
    const { onChange, to } = setup({ from: '2010-06-01', to: '2010-12-01' })
    edit(to, '2010-01-01')
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/tanggal akhir tidak boleh sebelum tanggal mulai/)
    expect(to).toHaveAttribute('aria-invalid', 'true')
  })
  it('di luar rentang data: galat, tidak dikomit', () => {
    const { onChange, from } = setup()
    edit(from, '2008-01-01')
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/di luar rentang data/)
  })
})
