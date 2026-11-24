import { act, cleanup, fireEvent, screen } from '@testing-library/react'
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
/** Edit lalu langsung blur: memaksa validasi/komit (perilaku debounce diuji terpisah). */
const edit = (el: HTMLInputElement, v: string) => {
  fireEvent.change(el, { target: { value: v } })
  fireEvent.blur(el)
}
const type = (el: HTMLInputElement, v: string) => fireEvent.change(el, { target: { value: v } })

const alertEl = () => document.querySelector('[aria-live="polite"]') as HTMLElement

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
    expect(alertEl()).toHaveTextContent(/tanggal akhir tidak boleh sebelum tanggal mulai/)
    expect(to).toHaveAttribute('aria-invalid', 'true')
  })
  it('di luar rentang data: galat, tidak dikomit', () => {
    const { onChange, from } = setup()
    edit(from, '2008-01-01')
    expect(onChange).not.toHaveBeenCalled()
    expect(alertEl()).toHaveTextContent(/di luar rentang data/)
  })
  it('galat memakai aria-live polite, bukan role alert', () => {
    const { to } = setup({ from: '2010-06-01', to: '2010-12-01' })
    edit(to, '2010-01-01')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(alertEl()).toHaveAttribute('id', to.getAttribute('aria-describedby'))
  })
  it('mengetik tahun lewat 0002/0020/0201: tanpa galat dan tanpa komit sampai jeda 400 ms, lalu satu komit', () => {
    vi.useFakeTimers()
    try {
      const { onChange, from } = setup()
      for (const v of ['0002-12-01', '0020-12-01', '0201-12-01', '2010-12-01']) {
        type(from, v)
        act(() => void vi.advanceTimersByTime(100))
        expect(alertEl()).toBeNull()
        expect(onChange).not.toHaveBeenCalled()
      }
      act(() => void vi.advanceTimersByTime(400))
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenCalledWith({ from: '2010-12-01', to: MAX })
      expect(alertEl()).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
  it('tahun antara di luar rentang yang dibiarkan setelah jeda menampilkan galat, tanpa komit', () => {
    vi.useFakeTimers()
    try {
      const { onChange, from } = setup()
      type(from, '0201-12-01')
      act(() => void vi.advanceTimersByTime(400))
      expect(onChange).not.toHaveBeenCalled()
      expect(alertEl()).toHaveTextContent(/di luar rentang data/)
      expect(from).toHaveAttribute('aria-invalid', 'true')
    } finally {
      vi.useRealTimers()
    }
  })
  it('Enter memaksa komit tanpa menunggu jeda', () => {
    const { onChange, from } = setup()
    type(from, '2010-03-01')
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.keyDown(from, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith({ from: '2010-03-01', to: MAX })
  })
})
