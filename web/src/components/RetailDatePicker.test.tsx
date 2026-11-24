import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithLang, renderWithProviders } from '../test/helpers'
import { getFiscalYear } from '../lib/retailCalendar'
import { RetailDatePicker } from './RetailDatePicker'

const MIN = '2009-12-01'
const MAX = '2011-12-09'
const MARCH = { from: '2010-03-01', to: '2010-03-10' }

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function setup(value: { from?: string; to?: string } = MARCH, lang: 'id' | 'en' = 'id', bounds = { min: MIN, max: MAX }) {
  const onApply = vi.fn()
  renderWithLang(<RetailDatePicker value={value} onApply={onApply} {...bounds} />, lang)
  return { onApply }
}
const openPicker = async () => {
  const trigger = screen.getByRole('button', { name: /Rentang tanggal|Date range/ })
  await userEvent.click(trigger)
  await screen.findByRole('dialog')
  return trigger
}
const day = (name: string) => screen.getByRole('button', { name })
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }))
const startEnd = () => [screen.getByTestId('picker-start').textContent, screen.getByTestId('picker-end').textContent]

describe('RetailDatePicker: pemicu dan buka/tutup', () => {
  it('teks pemicu id dan en, dengan rentang dan tanpa rentang', () => {
    setup({ from: MIN, to: MAX })
    expect(screen.getByRole('button', { name: /Rentang tanggal/ })).toHaveTextContent('1 Des 2009 – 9 Des 2011')
    cleanup()
    setup({}, 'id')
    expect(screen.getByRole('button', { name: 'Rentang tanggal: Seluruh data' })).toHaveTextContent('Seluruh data')
    cleanup()
    setup({ from: MIN, to: MAX }, 'en')
    expect(screen.getByRole('button', { name: /Date range/ })).toHaveTextContent('Dec 1, 2009 – Dec 9, 2011')
    cleanup()
    setup({}, 'en')
    expect(screen.getByRole('button', { name: 'Date range: All data' })).toHaveTextContent('All data')
  })

  it('membuka dialog; Batal menutup tanpa onApply dan fokus kembali ke pemicu', async () => {
    const { onApply } = setup()
    const trigger = screen.getByRole('button', { name: /Rentang tanggal/ })
    expect(screen.queryByRole('dialog')).toBeNull()
    await openPicker()
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Pilih rentang tanggal')
    await click('Batal')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(onApply).not.toHaveBeenCalled()
    await waitFor(() => expect(trigger).toHaveFocus())
  })

  it('Escape mengembalikan pilihan terterap dan menutup; buka ulang menampilkan nilai awal', async () => {
    const { onApply } = setup()
    const trigger = await openPicker()
    await click('15 Maret 2010')
    expect(startEnd()[0]).toBe('15 Mar 2010') // jangkar belum lengkap: awal tampil dari jangkar
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(onApply).not.toHaveBeenCalled()
    await waitFor(() => expect(trigger).toHaveFocus())
    await userEvent.click(trigger)
    await screen.findByRole('dialog')
    expect(startEnd()).toEqual(['1 Mar 2010', '10 Mar 2010'])
  })

  it('klik di luar menutup tanpa menerapkan', async () => {
    const onApply = vi.fn()
    renderWithProviders(<><RetailDatePicker value={MARCH} onApply={onApply} min={MIN} max={MAX} /><p>luar</p></>)
    await openPicker()
    await userEvent.setup({ pointerEventsCheck: 0 }).click(document.body)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(onApply).not.toHaveBeenCalled()
  })

  it('tanpa rentang: grid menyorot seluruh data dan Terapkan aktif', async () => {
    const { onApply } = setup({})
    await openPicker()
    expect(startEnd()).toEqual(['1 Des 2009', '9 Des 2011'])
    expect(day('1 Desember 2009')).toHaveAttribute('aria-pressed', 'true')
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: MIN, to: MAX })
  })
})

describe('RetailDatePicker: pilihan rentang', () => {
  it('dua klik: jangkar lalu ujung; Terapkan memancarkan {from,to} dan menutup', async () => {
    const { onApply } = setup()
    await openPicker()
    await click('12 Maret 2010')
    expect(screen.getByRole('button', { name: 'Terapkan' })).toBeDisabled() // belum lengkap
    expect(startEnd()[1]).toBe('Pilih tanggal akhir')
    await click('18 Maret 2010')
    expect(startEnd()).toEqual(['12 Mar 2010', '18 Mar 2010'])
    expect(screen.getByRole('button', { name: 'Terapkan' })).toBeEnabled()
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: '2010-03-12', to: '2010-03-18' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('klik kedua sebelum jangkar membentuk hull terurut', async () => {
    const { onApply } = setup()
    await openPicker()
    await click('18 Maret 2010')
    await click('12 Maret 2010')
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: '2010-03-12', to: '2010-03-18' })
  })

  it('pratinjau hover: hari di antara jangkar dan kursor tersorot sebelum klik kedua', async () => {
    setup()
    await openPicker()
    await click('12 Maret 2010')
    expect(day('14 Maret 2010')).toHaveAttribute('aria-pressed', 'false')
    await userEvent.hover(day('14 Maret 2010'))
    expect(day('13 Maret 2010')).toHaveAttribute('aria-pressed', 'true')
    expect(day('14 Maret 2010')).toHaveAttribute('aria-pressed', 'true')
    expect(day('15 Maret 2010')).toHaveAttribute('aria-pressed', 'false')
  })

  it('Shift/Ctrl tidak menambah rentang terpisah', async () => {
    const { onApply } = setup()
    await openPicker()
    await click('12 Maret 2010')
    await click('14 Maret 2010')
    await userEvent.keyboard('{Control>}')
    await userEvent.click(day('25 Maret 2010'))
    await userEvent.click(day('27 Maret 2010'))
    await userEvent.keyboard('{/Control}')
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: '2010-03-25', to: '2010-03-27' })
  })

  it('tombol minggu memilih seluruh minggu (Minggu-Sabtu, minggu ritel 5 FY2010)', async () => {
    const { onApply } = setup()
    await openPicker()
    await click('Pilih minggu 5')
    await click('Pilih minggu 5')
    expect(startEnd()).toEqual(['28 Feb 2010', '6 Mar 2010'])
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: '2010-02-28', to: '2010-03-06' })
  })

  it('mode Minggu: klik sebuah hari memilih minggunya', async () => {
    const { onApply } = setup()
    await openPicker()
    const weekBtn = screen.getByRole('button', { name: 'Minggu' })
    expect(weekBtn).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(weekBtn)
    expect(weekBtn).toHaveAttribute('aria-pressed', 'true')
    await click('10 Maret 2010')
    await click('10 Maret 2010')
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: '2010-03-07', to: '2010-03-13' })
  })

  it('judul bulan memilih seluruh bulan ritel (Maret FY2010 = 5 minggu)', async () => {
    const { onApply } = setup()
    await openPicker()
    expect(screen.getByText('Maret (5 mgg) · TF 2010')).toBeInTheDocument()
    await click('Pilih seluruh bulan Maret')
    await click('Pilih seluruh bulan Maret')
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: '2010-02-28', to: '2010-04-03' })
  })

  it('tampilan Tahunan: kuartal, bulan, dan tahun fiskal memilih hull unitnya', async () => {
    const F = getFiscalYear(2010, { pattern: '4-5-4' })
    const { onApply } = setup()
    await openPicker()
    await click('Tahunan')
    await click('Pilih kuartal 2')
    await click('Pilih kuartal 2')
    await click('Terapkan')
    expect(onApply).toHaveBeenLastCalledWith({ from: F.quarters[1].start, to: F.quarters[1].end })

    await openPicker()
    await click('Tahunan')
    await click('Pilih bulan Juni')
    await click('Pilih bulan Juni')
    await click('Terapkan')
    expect(onApply).toHaveBeenLastCalledWith({ from: F.months[4].start, to: F.months[4].end })

    await openPicker()
    await click('Tahunan')
    await click('Pilih tahun fiskal 2010')
    await click('Pilih tahun fiskal 2010')
    await click('Terapkan')
    expect(onApply).toHaveBeenLastCalledWith({ from: F.start, to: F.end })
    expect(F.start).toBe('2010-01-31')
  })

  it('klik kuartal lalu tahun memperluas hull dari jangkar', async () => {
    const F = getFiscalYear(2010, { pattern: '4-5-4' })
    const { onApply } = setup()
    await openPicker()
    await click('Tahunan')
    await click('Pilih kuartal 3')
    await click('Pilih kuartal 4')
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: F.quarters[2].start, to: F.quarters[3].end })
  })
})

describe('RetailDatePicker: batas data', () => {
  it('hari di luar [min,max] nonaktif dan tidak bisa dipilih', async () => {
    setup({ from: MIN, to: '2009-12-20' })
    await openPicker()
    const out = day('29 November 2009')
    expect(out).toBeDisabled()
    expect(day('1 Desember 2009')).toBeEnabled()
    await userEvent.click(out)
    expect(startEnd()).toEqual(['1 Des 2009', '20 Des 2009']) // tidak berubah
  })

  it('unit yang sebagian di luar data terpotong ke batas saat dipilih', async () => {
    const { onApply } = setup({ from: MIN, to: '2009-12-20' })
    await openPicker()
    // minggu 5 Des 2009 (29 Nov - 5 Des) terpotong ke 1 Des
    await click(/Pilih minggu 44/)
    await click(/Pilih minggu 44/)
    expect(startEnd()[0]).toBe('1 Des 2009')
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: '2009-12-01', to: '2009-12-05' })
  })

  it('bulan ritel yang melewati batas atas terpotong ke max', async () => {
    const { onApply } = setup({ from: '2011-11-01', to: MAX })
    await openPicker()
    expect(day('10 Desember 2011')).toBeDisabled()
    await click(/Pilih seluruh bulan Desember/)
    await click(/Pilih seluruh bulan Desember/)
    await click('Terapkan')
    expect(onApply.mock.calls[0][0].to).toBe(MAX)
  })

  it('pilihan tahun fiskal terbatas FY2009-FY2011 (select dan chip)', async () => {
    setup()
    await openPicker()
    const sel = screen.getByRole('combobox', { name: 'Tahun fiskal' })
    expect(within(sel).getAllByRole('option').map((o) => o.textContent)).toEqual(['TF 2009', 'TF 2010', 'TF 2011'])
    await click('Tahunan')
    expect(screen.getAllByRole('button', { name: /Pilih tahun fiskal/ }).map((b) => b.textContent)).toEqual(['2009', '2010', '2011'])
  })

  it('FY2009 terpilih penuh terpotong ke awal data', async () => {
    const { onApply } = setup()
    await openPicker()
    await click('Tahunan')
    await click('Pilih tahun fiskal 2009')
    await click('Pilih tahun fiskal 2009')
    expect(startEnd()[0]).toBe('1 Des 2009')
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: MIN, to: '2010-01-30' })
  })

  it('navigasi bulan dibatasi: sebelumnya nonaktif di awal data, berikutnya nonaktif di akhir', async () => {
    setup({ from: MIN, to: '2009-12-20' })
    await openPicker()
    expect(screen.getByRole('button', { name: 'Periode sebelumnya' })).toBeDisabled()
    const next = screen.getByRole('button', { name: 'Periode berikutnya' })
    expect(next).toBeEnabled()
    await userEvent.click(next)
    expect(screen.getByRole('button', { name: 'Periode sebelumnya' })).toBeEnabled()
    cleanup()
    setup({ from: '2011-11-01', to: MAX })
    await openPicker()
    expect(screen.getByRole('button', { name: 'Periode berikutnya' })).toBeDisabled()
  })

  it('pilih tahun fiskal di select memindahkan panel', async () => {
    setup()
    await openPicker()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Tahun fiskal' }), '2010')
    expect(screen.getByText('Februari (4 mgg) · TF 2010')).toBeInTheDocument()
    expect(screen.getByText('52 minggu')).toBeInTheDocument()
  })
})

describe('RetailDatePicker: pola dan tahun 53 minggu', () => {
  it('mengganti pola mengubah batas bulan (Maret FY2010: 5 minggu di 4-5-4, 4 di 4-4-5)', async () => {
    setup()
    await openPicker()
    expect(screen.getByRole('button', { name: '4-5-4' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Maret (5 mgg) · TF 2010')).toBeInTheDocument()
    await click('4-4-5')
    expect(screen.getByText('Maret (4 mgg) · TF 2010')).toBeInTheDocument()
    await click('5-4-4')
    expect(screen.getByText('Februari (5 mgg) · TF 2010')).toBeInTheDocument()
  })

  it('tampilan Tahunan menampilkan minggu per bulan sesuai pola', async () => {
    setup()
    await openPicker()
    await click('Tahunan')
    await userEvent.click(screen.getByRole('button', { name: 'Pilih tahun fiskal 2010' })) // jangkar; pindah ke FY2010
    expect(screen.getByRole('button', { name: 'Pilih bulan Maret' })).toHaveTextContent('5 mgg')
    await click('5-4-4')
    expect(screen.getByRole('button', { name: 'Pilih bulan Maret' })).toHaveTextContent('4 mgg')
    expect(screen.getByRole('button', { name: 'Pilih bulan Februari' })).toHaveTextContent('5 mgg')
  })

  it('meta tahun fiskal 53 minggu', async () => {
    setup({ from: '2012-02-01', to: '2012-03-01' }, 'id', { min: '2011-01-01', max: '2013-12-31' })
    await openPicker()
    expect(screen.getByText('53 minggu · tahun 53 minggu')).toBeInTheDocument()
  })
})

describe('RetailDatePicker: bahasa', () => {
  it('id: nama bulan, hari Minggu-pertama, tombol', async () => {
    setup()
    await openPicker()
    for (const d of ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']) expect(screen.getAllByText(d).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Mg').length).toBe(2)
    expect(screen.getByText('Maret (5 mgg) · TF 2010')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bulanan' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tahunan' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Batal' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Terapkan' })).toBeInTheDocument()
    expect(day('1 Maret 2010')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pilih minggu 5' })).toBeInTheDocument()
  })

  it('en: month names, weekday headers, buttons, aria-labels', async () => {
    setup(MARCH, 'en')
    await openPicker()
    for (const d of ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']) expect(screen.getAllByText(d).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Wk').length).toBe(2)
    expect(screen.getByText('March (5 wks) · FY 2010')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Monthly' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Yearly' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Pattern' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Apply' })).toBeInTheDocument()
    expect(day('March 1, 2010')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Select week 5' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Select full month March/ })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Fiscal year' })).toBeInTheDocument()
    expect(screen.getByText('52 weeks')).toBeInTheDocument()
  })
})

describe('RetailDatePicker: aksesibilitas dan layar sempit', () => {
  it('panah memindahkan fokus antar hari', async () => {
    setup()
    await openPicker()
    day('10 Maret 2010').focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(day('11 Maret 2010')).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    expect(day('18 Maret 2010')).toHaveFocus()
    await userEvent.keyboard('{ArrowLeft}{ArrowUp}')
    expect(day('10 Maret 2010')).toHaveFocus()
  })

  it('hari dalam rentang aria-pressed, di luar tidak', async () => {
    setup()
    await openPicker()
    expect(day('5 Maret 2010')).toHaveAttribute('aria-pressed', 'true')
    expect(day('11 Maret 2010')).toHaveAttribute('aria-pressed', 'false')
  })

  it('< 640 px: satu panel bulan, tombol sebelumnya/berikutnya di panel itu', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }))
    setup()
    await openPicker()
    expect(screen.getAllByRole('button', { name: /Pilih seluruh bulan/ })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Periode sebelumnya' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Periode berikutnya' })).toBeInTheDocument()
  })

  it('lebar: dua panel bulan', async () => {
    setup()
    await openPicker()
    expect(screen.getAllByRole('button', { name: /Pilih seluruh bulan/ })).toHaveLength(2)
  })
})
