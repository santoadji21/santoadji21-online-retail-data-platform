import { useState } from 'react'
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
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
  it('toggle grain hanya tiga grain (Bulanan, Kuartal, Tahunan) dan mengubah store + URL', async () => {
    renderWithProviders(<FilterBar />)
    const group = screen.getByRole('group', { name: 'Granularitas' })
    expect(group.querySelectorAll('button')).toHaveLength(3)
    await userEvent.click(screen.getByRole('button', { name: 'Kuartal' }))
    expect(useFiltersStore.getState().grain).toBe('QUARTER')
    expect(window.location.search).toContain('grain=QUARTER')
    expect(screen.getByRole('button', { name: 'Kuartal' })).toHaveAttribute('aria-pressed', 'true')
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

describe('FilterBar tambahan', () => {
  it('negara: pisah koma, Enter saat IME composing diabaikan, blur menyimpan teks', async () => {
    renderWithProviders(<FilterBar />)
    const input = screen.getByLabelText('Negara')
    await userEvent.type(input, 'France, Germany{Enter}')
    expect(useFiltersStore.getState().countries).toEqual(['France', 'Germany'])
    fireEvent.change(input, { target: { value: 'Spain' } })
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(useFiltersStore.getState().countries).toEqual(['France', 'Germany'])
    fireEvent.blur(input)
    expect(useFiltersStore.getState().countries).toEqual(['France', 'Germany', 'Spain'])
  })
  it('entri tanggal bertahap: nilai antara ditolak tanpa dikembalikan, lalu lengkap dikomit', () => {
    renderWithProviders(<FilterBar />)
    const from = screen.getByLabelText('Dari tanggal') as HTMLInputElement
    fireEvent.change(from, { target: { value: '0002-01-01' } })
    expect(from.value).toBe('0002-01-01')
    expect(screen.getByRole('alert')).toHaveTextContent('di luar rentang data')
    expect(useFiltersStore.getState().from).toBeUndefined()
    fireEvent.change(from, { target: { value: '2010-01-01' } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(useFiltersStore.getState().from).toBe('2010-01-01')
  })
  it('Atur ulang filter mengosongkan draft dan galat lokal; perubahan eksternal menyinkronkan input', async () => {
    renderWithProviders(<FilterBar />)
    const from = screen.getByLabelText('Dari tanggal') as HTMLInputElement
    fireEvent.change(from, { target: { value: '2008-01-01' } })
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Atur ulang filter' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect((screen.getByLabelText('Dari tanggal') as HTMLInputElement).value).toBe('')
    act(() => useFiltersStore.getState().set({ to: '2010-05-05' }))
    expect((screen.getByLabelText('Sampai tanggal') as HTMLInputElement).value).toBe('2010-05-05')
  })
})

describe('FilterBar notice', () => {
  it('catatan >60 karakter bertahan saat blur dan hilang pada edit berikutnya', () => {
    renderWithProviders(<FilterBar />)
    const input = screen.getByLabelText('Negara')
    fireEvent.change(input, { target: { value: 'x'.repeat(61) } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByText(/lebih dari 60 karakter/)).toBeInTheDocument()
    fireEvent.blur(input)
    expect(screen.getByText(/lebih dari 60 karakter/)).toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'F' } })
    expect(screen.queryByText(/lebih dari 60 karakter/)).not.toBeInTheDocument()
  })
})

describe('FilterBar minor', () => {
  it('koma saat mengetik tidak langsung membuat tag; nama >60 karakter memberi umpan balik', async () => {
    renderWithProviders(<FilterBar />)
    const input = screen.getByLabelText('Negara')
    await userEvent.type(input, 'France,')
    expect(useFiltersStore.getState().countries).toEqual([])
    await userEvent.type(input, ' Spain{Enter}')
    expect(useFiltersStore.getState().countries).toEqual(['France', 'Spain'])
    fireEvent.change(input, { target: { value: 'x'.repeat(61) } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(useFiltersStore.getState().countries).toEqual(['France', 'Spain'])
    expect(screen.getByText(/lebih dari 60 karakter/)).toBeInTheDocument()
  })
})

describe('DateRangePicker', () => {
  const Controlled = ({ initial, spy }: { initial: { from?: string; to?: string }; spy: (r: unknown) => void }) => {
    const [v, setV] = useState(initial)
    return (
      <DateRangePicker
        value={v}
        onChange={(r) => {
          spy(r)
          setV(r)
        }}
        min="2009-12-01"
        max="2011-12-09"
      />
    )
  }

  it('(a) from>to lalu to diperlebar: galat from hilang dan kedua nilai dikomit', () => {
    const spy = vi.fn()
    renderWithProviders(<Controlled initial={{ to: '2010-01-01' }} spy={spy} />)
    const from = screen.getByLabelText('Dari tanggal')
    const to = screen.getByLabelText('Sampai tanggal')
    fireEvent.change(from, { target: { value: '2010-02-01' } })
    expect(from).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Dari tanggal: tanggal mulai tidak boleh setelah tanggal akhir')
    expect(spy).not.toHaveBeenCalled()
    fireEvent.change(to, { target: { value: '2011-01-01' } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(from).not.toHaveAttribute('aria-invalid')
    expect(spy).toHaveBeenLastCalledWith({ from: '2010-02-01', to: '2011-01-01' })
    expect((from as HTMLInputElement).value).toBe('2010-02-01')
  })

  it('(b) edit yang tidak menyelesaikan konflik: galat tetap ada dan menyebut input yang terakhir diedit', () => {
    const spy = vi.fn()
    renderWithProviders(<Controlled initial={{ to: '2010-01-01' }} spy={spy} />)
    const from = screen.getByLabelText('Dari tanggal')
    const to = screen.getByLabelText('Sampai tanggal')
    fireEvent.change(from, { target: { value: '2010-02-01' } })
    fireEvent.change(to, { target: { value: '2010-01-15' } })
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('alert')).toHaveTextContent('Sampai tanggal: tanggal akhir tidak boleh sebelum tanggal mulai')
    expect(to).toHaveAttribute('aria-invalid', 'true')
    expect(from).not.toHaveAttribute('aria-invalid')
    expect(to.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id)
    expect(spy).not.toHaveBeenCalled()
  })

  it('(c) galat di input lain tidak terhapus oleh edit valid pada input ini', () => {
    const spy = vi.fn()
    renderWithProviders(<Controlled initial={{}} spy={spy} />)
    const from = screen.getByLabelText('Dari tanggal')
    const to = screen.getByLabelText('Sampai tanggal')
    fireEvent.change(from, { target: { value: '2008-01-01' } })
    fireEvent.change(to, { target: { value: '2010-01-01' } })
    expect(from).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Dari tanggal')
    expect(spy).toHaveBeenLastCalledWith({ to: '2010-01-01' })
  })
  const inverted = (spy: ReturnType<typeof vi.fn>) =>
    spy.mock.calls.map((c) => c[0] as { from?: string; to?: string }).filter((r) => r.from && r.to && r.from > r.to)

  it('(d) from tidak valid lalu to diedit di bawah from terkomit: tidak pernah komit terbalik, galat konflik di "Sampai tanggal"', () => {
    const spy = vi.fn()
    renderWithProviders(<Controlled initial={{ from: '2010-06-01' }} spy={spy} />)
    const from = screen.getByLabelText('Dari tanggal')
    const to = screen.getByLabelText('Sampai tanggal')
    fireEvent.change(from, { target: { value: '2009-01-01' } })
    fireEvent.change(to, { target: { value: '2010-01-01' } })
    expect(inverted(spy)).toEqual([])
    expect(spy).not.toHaveBeenCalled()
    const alerts = screen.getAllByRole('alert').map((a) => a.textContent)
    expect(alerts).toContain('Sampai tanggal: tanggal akhir tidak boleh sebelum tanggal mulai')
    expect(alerts.some((t) => t?.startsWith('Dari tanggal:') && t.includes('di luar rentang data'))).toBe(true)
    expect(to).toHaveAttribute('aria-invalid', 'true')
    expect(from).toHaveAttribute('aria-invalid', 'true')
    // Memperbaiki from menyelesaikan konflik dan mengomit keduanya.
    fireEvent.change(from, { target: { value: '2009-12-15' } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(spy).toHaveBeenLastCalledWith({ from: '2009-12-15', to: '2010-01-01' })
    expect(inverted(spy)).toEqual([])
  })

  it('(e) konflik tak terselesaikan lalu draft from menjadi tidak valid: tidak pernah komit terbalik', () => {
    const spy = vi.fn()
    renderWithProviders(<Controlled initial={{ from: '2010-06-01', to: '2010-08-01' }} spy={spy} />)
    const from = screen.getByLabelText('Dari tanggal')
    const to = screen.getByLabelText('Sampai tanggal')
    fireEvent.change(to, { target: { value: '2010-03-01' } }) // konflik dengan from 2010-06-01
    expect(screen.getByRole('alert')).toHaveTextContent('Sampai tanggal: tanggal akhir tidak boleh sebelum tanggal mulai')
    fireEvent.change(from, { target: { value: '2008-01-01' } }) // from kini tidak valid
    expect(inverted(spy)).toEqual([])
    expect(spy).not.toHaveBeenCalled()
    const alerts = screen.getAllByRole('alert').map((a) => a.textContent)
    expect(alerts).toContain('Sampai tanggal: tanggal akhir tidak boleh sebelum tanggal mulai')
    expect(alerts.some((t) => t?.startsWith('Dari tanggal:') && t.includes('di luar rentang data'))).toBe(true)
    // Lalu to diedit lagi (masih di bawah from terkomit): tetap tidak komit terbalik.
    fireEvent.change(to, { target: { value: '2010-04-01' } })
    expect(inverted(spy)).toEqual([])
    expect(spy).not.toHaveBeenCalled()
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toContain(
      'Sampai tanggal: tanggal akhir tidak boleh sebelum tanggal mulai',
    )
  })

  it('(f) urutan edit skrip: setiap payload onChange memenuhi from <= to atau salah satu sisi kosong', () => {
    type Step = ['from' | 'to', string]
    const V = ['2010-01-01', '2010-06-01', '2011-01-01', '2008-01-01', '2012-01-01', '2010-02-30', '']
    const scripts: { initial: { from?: string; to?: string }; steps: Step[] }[] = [
      { initial: { from: '2010-06-01' }, steps: [['from', V[3]], ['to', V[0]], ['to', V[2]], ['from', V[1]]] },
      { initial: { to: '2010-01-01' }, steps: [['to', V[4]], ['from', V[1]], ['to', V[6]], ['from', V[5]], ['to', V[0]]] },
      { initial: { from: '2010-01-01', to: '2011-01-01' }, steps: [['from', V[5]], ['to', V[0]], ['to', V[3]], ['from', V[2]], ['to', V[6]]] },
      { initial: {}, steps: [['from', V[2]], ['to', V[0]], ['from', V[6]], ['to', V[4]], ['from', V[1]], ['to', V[2]]] },
      { initial: { from: '2010-06-01', to: '2011-01-01' }, steps: [['to', V[0]], ['from', V[4]], ['to', V[1]], ['from', V[3]], ['to', V[0]], ['from', V[6]]] },
      { initial: { from: '2011-01-01' }, steps: [['to', V[5]], ['from', V[3]], ['to', V[1]], ['from', V[0]], ['to', V[6]], ['from', V[2]]] },
    ]
    for (const { initial, steps } of scripts) {
      const spy = vi.fn()
      const { unmount } = renderWithProviders(<Controlled initial={initial} spy={spy} />)
      for (const [k, v] of steps) {
        fireEvent.change(screen.getByLabelText(k === 'from' ? 'Dari tanggal' : 'Sampai tanggal'), { target: { value: v } })
      }
      expect(inverted(spy), JSON.stringify({ initial, steps })).toEqual([])
      unmount()
    }
  })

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
    expect(screen.getByRole('alert')).toHaveTextContent(/tanggal mulai tidak boleh setelah tanggal akhir/i)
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
