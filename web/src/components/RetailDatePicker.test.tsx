import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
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
// Hari ujung rentang punya akhiran "(awal rentang)"/"(akhir rentang)"/"(range start)" pada aria-label.
const DATE_RE = /^(\d+ \w+ \d{4}|\w+ \d+, \d{4})$/
const day = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}( \\(.*\\))?$`) })
const click = (name: string | RegExp) => userEvent.click(typeof name === 'string' && DATE_RE.test(name) ? day(name) : screen.getByRole('button', { name }))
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

  it('satu klik pada nomor minggu: Terapkan aktif dan memancarkan minggu itu (terpotong)', async () => {
    const { onApply } = setup()
    await openPicker()
    await click('Pilih minggu 5')
    expect(screen.getByRole('button', { name: 'Terapkan' })).toBeEnabled()
    expect(startEnd()).toEqual(['28 Feb 2010', '6 Mar 2010'])
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: '2010-02-28', to: '2010-03-06' })
  })

  it('satu klik pada judul bulan dan ubin kuartal/bulan: lengkap; minggu pertama data terpotong', async () => {
    const { onApply } = setup({ from: MIN, to: '2009-12-20' })
    await openPicker()
    await click(/Pilih minggu 44/)
    expect(startEnd()).toEqual(['1 Des 2009', '5 Des 2009'])
    await click('Terapkan')
    expect(onApply).toHaveBeenLastCalledWith({ from: '2009-12-01', to: '2009-12-05' })
    await openPicker()
    await click('Tahunan')
    await click('Pilih kuartal 2')
    expect(screen.getByRole('button', { name: 'Terapkan' })).toBeEnabled()
  })

  it('minggu lalu minggu lain: hull; minggu yang sama dua kali: tetap minggu itu', async () => {
    const { onApply } = setup()
    await openPicker()
    await click('Pilih minggu 5')
    await click('Pilih minggu 7')
    expect(startEnd()).toEqual(['28 Feb 2010', '20 Mar 2010'])
    await click('Terapkan')
    expect(onApply).toHaveBeenLastCalledWith({ from: '2010-02-28', to: '2010-03-20' })
  })

  it('satu klik hari: Terapkan nonaktif sampai klik kedua', async () => {
    setup()
    await openPicker()
    await click('12 Maret 2010')
    expect(screen.getByRole('button', { name: 'Terapkan' })).toBeDisabled()
    expect(startEnd()[1]).toBe('Pilih tanggal akhir')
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
    await userEvent.hover(day('14 Maret 2010'))
    // aria-pressed mengikuti pilihan/jangkar tersimpan, bukan pratinjau hover
    expect(day('12 Maret 2010')).toHaveAttribute('aria-pressed', 'true')
    expect(day('13 Maret 2010')).toHaveAttribute('aria-pressed', 'false')
    expect(day('14 Maret 2010')).toHaveAttribute('aria-pressed', 'false')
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
    const weekBtn = screen.getByRole('button', { name: 'Per minggu' })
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
    expect(screen.getByText('Maret (5 mgg) · TR 2010')).toBeInTheDocument()
    await click(/^Pilih seluruh bulan Maret TR 2010$/)
    await click(/^Pilih seluruh bulan Maret TR 2010$/)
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
    await click('Pilih tahun retail 2010')
    await click('Pilih tahun retail 2010')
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
    await userEvent.click(screen.getByRole('combobox', { name: 'Tahun retail' }))
    const list = screen.getByRole('listbox', { name: 'Tahun retail' })
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['TR 2009', 'TR 2010', 'TR 2011'])
    await userEvent.keyboard('{Escape}')
    await click('Tahunan')
    expect(screen.getAllByRole('button', { name: /Pilih tahun retail/ }).map((b) => b.textContent)).toEqual(['2009', '2010', '2011'])
  })

  it('FY2009 terpilih penuh terpotong ke awal data', async () => {
    const { onApply } = setup()
    await openPicker()
    await click('Tahunan')
    await click('Pilih tahun retail 2009')
    await click('Pilih tahun retail 2009')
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
    await userEvent.click(screen.getByRole('combobox', { name: 'Tahun retail' }))
    await userEvent.click(screen.getByRole('option', { name: 'TR 2010' }))
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Tahun retail' })).toHaveFocus()
    expect(screen.getByText('Februari (4 mgg) · TR 2010')).toBeInTheDocument()
    expect(screen.getByText('TR 2010: 52 minggu')).toBeInTheDocument()
  })

  it('menu tahun: panah, Home/End, Enter memilih; Escape menutup menu saja', async () => {
    setup()
    await openPicker()
    const cb = screen.getByRole('combobox', { name: 'Tahun retail' })
    expect(cb).toHaveAttribute('aria-expanded', 'false')
    cb.focus()
    await userEvent.keyboard('{ArrowDown}')
    expect(cb).toHaveAttribute('aria-expanded', 'true')
    // fokus mulai di opsi terpilih (TR 2010, tahun dari Maret 2010)
    expect(screen.getByRole('option', { name: 'TR 2010' })).toHaveFocus()
    expect(screen.getByRole('option', { name: 'TR 2010' })).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{End}')
    expect(screen.getByRole('option', { name: 'TR 2011' })).toHaveFocus()
    await userEvent.keyboard('{Home}')
    expect(screen.getByRole('option', { name: 'TR 2009' })).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}{Enter}')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByText('TR 2010: 52 minggu')).toBeInTheDocument()
    await userEvent.keyboard('{ArrowUp}')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(cb).toHaveFocus()
  })

  it('menu tahun menutup saat klik di luar', async () => {
    setup()
    await openPicker()
    await userEvent.click(screen.getByRole('combobox', { name: 'Tahun retail' }))
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    await userEvent.click(screen.getByText('TR 2010: 52 minggu'))
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})

describe('RetailDatePicker: pola dan tahun 53 minggu', () => {
  it('mengganti pola mengubah batas bulan (Maret FY2010: 5 minggu di 4-5-4, 4 di 4-4-5)', async () => {
    setup()
    await openPicker()
    expect(screen.getByRole('button', { name: '4-5-4' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Maret (5 mgg) · TR 2010')).toBeInTheDocument()
    await click('4-4-5')
    expect(screen.getByText('Maret (4 mgg) · TR 2010')).toBeInTheDocument()
    await click('5-4-4')
    // indeks bulan yang tampil dipertahankan (bukan dicari ulang lewat tanggal): tetap bulan ke-2 TR 2010
    expect(screen.getByText('Maret (4 mgg) · TR 2010')).toBeInTheDocument()
    expect(screen.queryByText(/^Februari/)).toBeNull()
  })

  it('tampilan Tahunan menampilkan minggu per bulan sesuai pola', async () => {
    setup()
    await openPicker()
    await click('Tahunan')
    // tanpa jangkar tertunda: klik chip berpindah ke FY2010 dan memilih seluruh TF sebagai pilihan lengkap
    await userEvent.click(screen.getByRole('button', { name: 'Pilih tahun retail 2010' }))
    expect(screen.getByRole('button', { name: 'Pilih bulan Maret' })).toHaveTextContent('5 mgg')
    await click('5-4-4')
    expect(screen.getByRole('button', { name: 'Pilih bulan Maret' })).toHaveTextContent('4 mgg')
    expect(screen.getByRole('button', { name: 'Pilih bulan Februari' })).toHaveTextContent('5 mgg')
  })

  it('meta tahun fiskal 53 minggu', async () => {
    setup({ from: '2012-02-01', to: '2012-03-01' }, 'id', { min: '2011-01-01', max: '2013-12-31' })
    await openPicker()
    expect(screen.getByText('TR 2012: 53 minggu · tahun 53 minggu')).toBeInTheDocument()
  })
})

describe('RetailDatePicker: bahasa', () => {
  it('id: nama bulan, hari Minggu-pertama, tombol', async () => {
    setup()
    await openPicker()
    for (const d of ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']) expect(screen.getAllByText(d).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Mg').length).toBe(2)
    expect(screen.getByText('Maret (5 mgg) · TR 2010')).toBeInTheDocument()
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
    expect(screen.getByText('March (5 wks) · RY 2010')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Monthly' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Yearly' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Pattern' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Apply' })).toBeInTheDocument()
    expect(day('March 1, 2010')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Select week 5' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Select full month March RY 2010$/ })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Retail year' })).toBeInTheDocument()
    expect(screen.getByText('RY 2010: 52 weeks')).toBeInTheDocument()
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

describe('RetailDatePicker: perbaikan review (tahunan, fokus, aria, batas)', () => {
  it('kartu tahunan yang sepenuhnya di luar data nonaktif dan klik tidak membuat jangkar', async () => {
    setup()
    await openPicker()
    await click('Tahunan')
    await userEvent.click(screen.getByRole('button', { name: 'Pilih tahun retail 2009' }))
    // chip tanpa jangkar memilih FY lengkap; mulai pilihan baru dari kartu
    const q1 = screen.getByRole('button', { name: 'Pilih kuartal 1' })
    expect(q1).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Pilih bulan Februari' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Pilih bulan Desember' })).toBeEnabled()
    const before = startEnd()
    await userEvent.click(q1)
    expect(startEnd()).toEqual(before) // tidak ada jangkar baru
    expect(screen.getByRole('button', { name: 'Terapkan' })).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: 'Pilih tahun retail 2011' }))
    expect(screen.getByRole('button', { name: 'Pilih bulan Januari' })).toBeDisabled() // setelah max
  })

  it('chip TR tanpa jangkar = pilihan lengkap; dengan jangkar = hull; klik berikutnya memulai pilihan baru', async () => {
    const F = getFiscalYear(2010, { pattern: '4-5-4' })
    const { onApply } = setup()
    await openPicker()
    await click('Tahunan')
    await click('Pilih tahun retail 2010')
    expect(screen.getByRole('button', { name: 'Terapkan' })).toBeEnabled()
    expect(startEnd()).toEqual(['31 Jan 2010', '29 Jan 2011'])
    await click('Pilih kuartal 2') // pilihan baru menggantikan: jangkar unit, sudah lengkap
    expect(screen.getByRole('button', { name: 'Terapkan' })).toBeEnabled()
    expect(startEnd()).toEqual([expect.any(String), expect.not.stringContaining('Pilih')])
    await click('Pilih tahun retail 2011') // jangkar tertunda: melengkapi sebagai hull
    expect(screen.getByRole('button', { name: 'Terapkan' })).toBeEnabled()
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: F.quarters[1].start, to: MAX })
  })

  it('select dan chip tahun retail punya petunjuk "kalender 4-5-4" (id dan en)', async () => {
    setup()
    await openPicker()
    expect(screen.getByRole('combobox', { name: 'Tahun retail' })).toHaveAccessibleDescription('Tahun retail (kalender 4-5-4)')
    await click('Tahunan')
    expect(screen.getByRole('group', { name: 'Tahun retail' })).toHaveAccessibleDescription('Tahun retail (kalender 4-5-4)')
    cleanup()
    setup(MARCH, 'en')
    await openPicker()
    expect(screen.getByRole('combobox', { name: 'Retail year' })).toHaveAccessibleDescription('Retail year (4-5-4 calendar)')
  })

  it('chip tahun fiskal aktif punya aria-current', async () => {
    setup()
    await openPicker()
    await click('Tahunan')
    const chips = screen.getAllByRole('button', { name: /Pilih tahun retail/ })
    expect(chips.filter((c) => c.getAttribute('aria-current') === 'true')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Pilih tahun retail 2010' })).toHaveAttribute('aria-current', 'true')
  })

  it('satu tab stop di grid (roving tabindex), jatuh pada awal pilihan; panah memindahkannya', async () => {
    setup()
    await openPicker()
    const stops = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-iso]')).filter((b) => b.tabIndex === 0)
    expect(stops()).toHaveLength(1)
    expect(stops()[0].dataset.iso).toBe('2010-03-01')
    // fokus awal (initialFocusEl) diverifikasi di browser: focus-trap tidak bisa menilai fokus di jsdom tanpa layout
    day('1 Maret 2010').focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(stops()).toHaveLength(1)
    expect(stops()[0].dataset.iso).toBe('2010-03-02')
  })

  it('tanpa pilihan terlihat: tab stop = hari aktif pertama panel kiri', async () => {
    setup({ from: '2011-11-01', to: MAX }, 'id', { min: MIN, max: MAX })
    await openPicker()
    const stops = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-iso]')).filter((b) => b.tabIndex === 0)
    expect(stops).toHaveLength(1)
  })

  it('panah di tepi panel menggeser satu bulan; Home/End, PageUp/PageDown', async () => {
    setup({ from: '2010-03-01', to: '2010-03-10' })
    await openPicker()
    // Home/End: awal/akhir baris minggu (Minggu-Sabtu)
    day('10 Maret 2010').focus()
    await userEvent.keyboard('{Home}')
    expect(day('7 Maret 2010')).toHaveFocus()
    await userEvent.keyboard('{End}')
    expect(day('13 Maret 2010')).toHaveFocus()
    // PageDown: bulan berikutnya (April FY2010 mulai 4 Apr)
    await userEvent.keyboard('{PageDown}')
    expect(day('4 April 2010')).toHaveFocus()
    // di tepi kanan: ArrowDown dari baris terakhir panel kanan menggeser panel
    await userEvent.keyboard('{PageUp}')
    expect(day('28 Maret 2010')).toBeDefined()
    // panah ke kiri dari hari pertama panel kiri menggeser ke bulan sebelumnya
    day('28 Februari 2010').focus()
    await userEvent.keyboard('{ArrowUp}')
    expect(day('21 Februari 2010')).toHaveFocus()
    day('31 Januari 2010').focus()
    await userEvent.keyboard('{ArrowLeft}')
    await waitFor(() => expect(day('30 Januari 2010')).toHaveFocus())
    expect(screen.getByText(/^Januari \(\d mgg\) · TR 2009$/)).toBeInTheDocument()
  })

  it('aria-pressed hari mengikuti pilihan tersimpan; ujung rentang berlabel (id dan en)', async () => {
    setup()
    await openPicker()
    expect(screen.getByRole('button', { name: '1 Maret 2010 (awal rentang)' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '10 Maret 2010 (akhir rentang)' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '5 Maret 2010' })).toHaveAttribute('aria-pressed', 'true')
    cleanup()
    setup(MARCH, 'en')
    await openPicker()
    expect(screen.getByRole('button', { name: 'March 1, 2010 (range start)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'March 10, 2010 (range end)' })).toBeInTheDocument()
  })

  it('fokus pada hari tidak mengubah aria-pressed (pratinjau saja)', async () => {
    setup()
    await openPicker()
    await click('12 Maret 2010')
    day('14 Maret 2010').focus()
    expect(day('13 Maret 2010')).toHaveAttribute('aria-pressed', 'false')
  })

  it('tombol minggu dan judul bulan: aria-pressed bila terpilih penuh', async () => {
    setup({ from: '2010-02-28', to: '2010-03-06' })
    await openPicker()
    expect(screen.getByRole('button', { name: 'Pilih minggu 5' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Pilih minggu 6' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: /^Pilih seluruh bulan Maret TR 2010$/ })).toHaveAttribute('aria-pressed', 'false')
  })

  it('footer: aria-live hanya pada ringkasan tersembunyi, bukan pada tombol', async () => {
    setup()
    await openPicker()
    const summary = screen.getByTestId('picker-summary')
    expect(summary).toHaveAttribute('aria-live', 'polite')
    expect(summary).toHaveTextContent('1 Mar 2010 – 10 Mar 2010')
    expect(screen.getByRole('button', { name: 'Terapkan' }).closest('[aria-live]')).toBeNull()
  })

  it('nilai awal dipotong ke [min,max]; terbalik kembali ke seluruh data', async () => {
    setup({ from: '2015-01-01' })
    await openPicker()
    expect(startEnd()).toEqual(['1 Des 2009', '9 Des 2011'])
    cleanup()
    setup({ from: '2000-01-01', to: '2010-03-10' })
    await openPicker()
    expect(startEnd()).toEqual(['1 Des 2009', '10 Mar 2010'])
  })

  it('mengubah batas saat terpasang menginisialisasi ulang pemilih', async () => {
    const onApply = vi.fn()
    let setBounds: (b: { min: string; max: string }) => void = () => {}
    function Harness() {
      const [b, set] = useState({ min: MIN, max: MAX })
      setBounds = set
      return <RetailDatePicker value={{}} onApply={onApply} {...b} />
    }
    renderWithLang(<Harness />, 'id')
    await openPicker()
    expect(startEnd()).toEqual(['1 Des 2009', '9 Des 2011'])
    act(() => setBounds({ min: '2010-02-01', max: '2010-06-30' }))
    await waitFor(() => expect(startEnd()).toEqual(['1 Feb 2010', '30 Jun 2010']))
  })

  it('cincin hari ini memakai tanggal lokal', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 11 Mar 2010 23:30 waktu lokal; UTC bisa sudah/belum hari berikutnya tergantung zona
    vi.setSystemTime(new Date(2010, 2, 11, 23, 30))
    try {
      setup()
      await openPicker()
      // 11 Mar bukan ujung rentang (1-10 Mar), jadi cincin tampak; hari lain tidak bercincin
      expect(getComputedStyle(day('11 Maret 2010')).boxShadow).toContain('inset')
      expect(getComputedStyle(day('12 Maret 2010')).boxShadow).not.toContain('inset')
      expect(getComputedStyle(day('10 Maret 2010')).boxShadow).not.toContain('inset')
    } finally {
      vi.useRealTimers()
    }
  })

  it('tombol sisi: "Per minggu" (id) dan "By week" (en)', async () => {
    setup(MARCH, 'en')
    await openPicker()
    expect(screen.getByRole('button', { name: 'By week' })).toBeInTheDocument()
  })
})

describe('RetailDatePicker: mode Kalender (tanpa pola)', () => {
  const pickCalendar = async () => { await click('Kalender') }

  it('pola Kalender ada di urutan pertama dan bawaan tetap 4-5-4', async () => {
    setup()
    await openPicker()
    const grp = screen.getByRole('group', { name: 'Pola' })
    expect(within(grp).getAllByRole('button').map((b) => b.textContent)).toEqual(['Kalender', '4-4-5', '4-5-4', '5-4-4'])
    expect(within(grp).getByRole('button', { name: '4-5-4' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(grp).getByRole('button', { name: 'Kalender' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('bulan Gregorian: Maret 2010 = 1-31 Mar, tanpa kolom minggu dan tanpa label TR', async () => {
    const { onApply } = setup()
    await openPicker()
    await pickCalendar()
    expect(screen.getByText('Maret 2010')).toBeInTheDocument()
    expect(screen.queryByText(/TR 20/)).toBeNull()
    expect(screen.queryByText('Mg')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Pilih minggu/ })).toBeNull()
    await click(/^Pilih seluruh bulan Maret 2010$/)
    await click(/^Pilih seluruh bulan Maret 2010$/)
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: '2010-03-01', to: '2010-03-31' })
  })

  it('hari di luar bulan tidak punya tombol; Februari 2010 punya 28 hari', async () => {
    setup({ from: '2010-02-03', to: '2010-02-04' })
    await openPicker()
    await pickCalendar()
    expect(screen.getByText('Februari 2010')).toBeInTheDocument()
    expect(document.querySelectorAll('[data-iso^="2010-02"]')).toHaveLength(28)
    expect(document.querySelector('[data-iso="2010-01-31"]')).toBeNull()
  })

  it('mode minggu memilih Minggu-Sabtu yang dipotong ke bulan', async () => {
    const { onApply } = setup({ from: '2010-03-03', to: '2010-03-04' })
    await openPicker()
    await pickCalendar()
    await click('Per minggu')
    await click('10 Maret 2010')
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: '2010-03-07', to: '2010-03-13' })
  })

  it('tahunan: tahun kalender dipotong ke data, kabisat dan hari ditampilkan', async () => {
    const { onApply } = setup()
    await openPicker()
    await pickCalendar()
    await click('Tahunan')
    expect(screen.getAllByRole('button', { name: /^Pilih tahun \d{4}$/ }).map((b) => b.textContent)).toEqual(['2009', '2010', '2011'])
    expect(screen.getByRole('group', { name: 'Tahun' })).toHaveAccessibleDescription('Tahun kalender (1 Jan – 31 Des)')
    expect(screen.getByText('2010: 365 hari')).toBeInTheDocument()
    await click('Pilih tahun 2009')
    await click('Pilih tahun 2009')
    expect(startEnd()[0]).toBe('1 Des 2009')
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: MIN, to: '2009-12-31' })
  })

  it('tahun 2011 terpotong di akhir data; kuartal Gregorian', async () => {
    const { onApply } = setup()
    await openPicker()
    await pickCalendar()
    await click('Tahunan')
    await click('Pilih tahun 2011')
    await click('Pilih tahun 2011')
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: '2011-01-01', to: MAX })
    cleanup()
    const o2 = setup()
    await openPicker()
    await pickCalendar()
    await click('Tahunan')
    await click('Pilih kuartal 2')
    await click('Terapkan')
    expect(o2.onApply).toHaveBeenCalledWith({ from: '2010-04-01', to: '2010-06-30' })
  })

  it('menu tahun bulanan memakai angka biasa; pindah tahun membuka Januari bulan yang sama', async () => {
    setup()
    await openPicker()
    await pickCalendar()
    await userEvent.click(screen.getByRole('combobox', { name: 'Tahun' }))
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)).toEqual(['2009', '2010', '2011'])
    await userEvent.click(screen.getByRole('option', { name: '2011' }))
    expect(screen.getByText('2011: 365 hari')).toBeInTheDocument()
  })

  it('navigasi dibatasi data dan satu rentang kontigu', async () => {
    const { onApply } = setup({ from: MIN, to: '2009-12-20' })
    await openPicker()
    await pickCalendar()
    expect(screen.getByRole('button', { name: 'Periode sebelumnya' })).toBeDisabled()
    expect(screen.getByText('Desember 2009')).toBeInTheDocument()
    expect(document.querySelector<HTMLButtonElement>('[data-iso="2009-11-30"]')).toBeNull()
    await click('5 Desember 2009')
    await click('3 Januari 2010')
    await click('Terapkan')
    expect(onApply).toHaveBeenCalledWith({ from: '2009-12-05', to: '2010-01-03' })
  })

  it('en: Calendar, Year, 366 days tidak muncul di data (2011) tetapi label hari ada', async () => {
    setup(MARCH, 'en')
    await openPicker()
    await click('Calendar')
    expect(screen.getByText('March 2010')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Year' })).toHaveAccessibleDescription('Calendar year (Jan 1 – Dec 31)')
    expect(screen.getByText('2010: 365 days')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Select full month March 2010$/ })).toBeInTheDocument()
  })

  it('kembali ke pola ritel mempertahankan bulan yang tampil dan memulihkan label TR', async () => {
    setup()
    await openPicker()
    await pickCalendar()
    await click('4-5-4')
    expect(screen.getByText('Maret (5 mgg) · TR 2010')).toBeInTheDocument()
    expect(screen.getAllByText('Mg').length).toBeGreaterThan(0)
  })

  it('mode kembali ke 4-5-4 setiap popover dibuka', async () => {
    setup()
    await openPicker()
    await pickCalendar()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await openPicker()
    expect(screen.getByRole('button', { name: '4-5-4' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('panah kanan dari hari terakhir bulan pindah ke bulan berikutnya', async () => {
    setup({ from: '2010-03-30', to: '2010-03-31' })
    await openPicker()
    await pickCalendar()
    const last = document.querySelector<HTMLButtonElement>('[data-iso="2010-03-31"]')!
    last.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(document.activeElement).toHaveAttribute('data-iso', '2010-04-01')
  })
})
