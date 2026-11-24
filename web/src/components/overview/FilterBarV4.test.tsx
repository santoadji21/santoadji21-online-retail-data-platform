import { Box, Switch } from '@chakra-ui/react'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFiltersStore } from '../../state/filters'
import { renderWithLang, renderWithProviders } from '../../test/helpers'
import { FilterBarV4 } from './FilterBarV4'

const OPTIONS = ['France', 'Germany', 'United Kingdom']
const base = { min: '2009-12-01', max: '2011-12-09', countryOptions: OPTIONS, onResetSegments: () => {} }

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  useFiltersStore.getState().reset()
})
afterEach(cleanup)

describe('FilterBarV4', () => {
  it('grain: lima tombol, mengubah store', async () => {
    renderWithProviders(<FilterBarV4 {...base} />)
    const group = screen.getByRole('group', { name: 'Granularitas' })
    expect(group.querySelectorAll('button')).toHaveLength(5)
    expect([...group.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Harian', 'Mingguan', 'Bulanan', 'Kuartal', 'Tahunan'])
    await userEvent.click(screen.getByRole('button', { name: 'Kuartal' }))
    expect(useFiltersStore.getState().grain).toBe('QUARTER')
    await userEvent.click(screen.getByRole('button', { name: 'Harian' }))
    expect(useFiltersStore.getState().grain).toBe('DAY')
    await userEvent.click(screen.getByRole('button', { name: 'Mingguan' }))
    expect(useFiltersStore.getState().grain).toBe('WEEK_RETAIL')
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
  it('toggle bandingkan tahun lalu dan Atur ulang berada di baris filter yang sama (bukan terpisah ke kanan)', () => {
    renderWithProviders(<FilterBarV4 {...base} />)
    const bar = screen.getByTestId('filter-bar')
    const toggle = screen.getByRole('checkbox', { name: 'Bandingkan tahun lalu' })
    const reset = screen.getByRole('button', { name: 'Atur ulang' })
    expect(bar.contains(toggle)).toBe(true)
    expect(toggle.closest('[title]')?.parentElement?.contains(reset)).toBe(true)
    expect(getComputedStyle(toggle.closest('[title]')!.parentElement as HTMLElement).marginLeft).not.toBe('auto')
  })
  it('toggle bandingkan tahun lalu: helper 364 hari hanya sebagai title/aria-description', async () => {
    renderWithProviders(<FilterBarV4 {...base} />)
    const toggle = screen.getByRole('checkbox', { name: 'Bandingkan tahun lalu' })
    expect(toggle).toBeChecked() // default aktif
    await userEvent.click(toggle)
    expect(useFiltersStore.getState().compareLastYear).toBe(false)
    // kalimat penjelas hanya tooltip + aria-description, tidak terlihat sebagai teks
    expect(screen.queryByText(/geseran 364 hari/)).toBeNull()
    expect(toggle).toHaveAttribute('aria-description', expect.stringContaining('geseran 364 hari'))
    expect(toggle.closest('[title]')).toHaveAttribute('title', expect.stringContaining('geseran 364 hari'))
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
  it('kompak: font dasar 13px; "Hapus rentang" tersembunyi tanpa rentang dan muncul saat rentang diset', () => {
    renderWithProviders(<FilterBarV4 {...base} />)
    expect(getComputedStyle(screen.getByTestId('filter-bar')).fontSize).toBe('13px')
    expect(screen.queryByRole('button', { name: 'Hapus rentang' })).toBeNull()
    expect(screen.getByRole('button', { name: /Rentang tanggal/ })).toHaveTextContent('Seluruh data')
  })
  it('"Hapus rentang" muncul bila rentang diset dan mengosongkan store', async () => {
    useFiltersStore.getState().set({ from: '2010-03-01', to: '2010-06-30' })
    renderWithProviders(<FilterBarV4 {...base} />)
    expect(screen.getByRole('button', { name: /Rentang tanggal/ })).toHaveTextContent('1 Mar 2010 – 30 Jun 2010')
    await userEvent.click(screen.getByRole('button', { name: 'Hapus rentang' }))
    expect(useFiltersStore.getState().from).toBeUndefined()
    expect(useFiltersStore.getState().to).toBeUndefined()
    expect(screen.queryByRole('button', { name: 'Hapus rentang' })).toBeNull()
  })
  it('Terapkan di pemilih tanggal mengisi store; rentang sama dengan batas data -> store undefined', async () => {
    renderWithProviders(<FilterBarV4 {...base} />)
    await userEvent.click(screen.getByRole('button', { name: /Rentang tanggal/ }))
    await userEvent.click(screen.getByRole('button', { name: '15 Desember 2009' }))
    await userEvent.click(screen.getByRole('button', { name: '20 Desember 2009' }))
    await userEvent.click(screen.getByRole('button', { name: 'Terapkan' }))
    expect(useFiltersStore.getState().from).toBe('2009-12-15')
    expect(useFiltersStore.getState().to).toBe('2009-12-20')
    await userEvent.click(screen.getByRole('button', { name: /Rentang tanggal/ }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Tahunan' })) // dialog: tombol grain 'Tahunan' di filter bar punya nama sama
    // klik chip TR tanpa jangkar = pilihan lengkap; mulai jangkar dari kartu bulan lalu lengkapi dengan chip TR 2011
    await userEvent.click(screen.getByRole('button', { name: 'Pilih tahun retail 2009' }))
    await userEvent.click(screen.getByRole('button', { name: 'Pilih bulan Desember' }))
    await userEvent.click(screen.getByRole('button', { name: 'Pilih tahun retail 2011' }))
    await userEvent.click(screen.getByRole('button', { name: 'Terapkan' }))
    expect(useFiltersStore.getState().from).toBeUndefined()
    expect(useFiltersStore.getState().to).toBeUndefined()
  })
  it('bahasa Inggris: label filter, pemicu tanggal, menu negara', async () => {
    useFiltersStore.getState().set({ from: '2010-03-01', to: '2010-06-30' })
    renderWithLang(<FilterBarV4 {...base} />, 'en')
    expect(screen.getByRole('group', { name: 'Granularity' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Quarterly' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Date range/ })).toHaveTextContent('Mar 1, 2010 – Jun 30, 2010')
    expect(screen.getByRole('button', { name: 'Clear range' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Countries/ })).toHaveTextContent('All')
    expect(screen.getByRole('checkbox', { name: 'Compare with last year' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Countries/ }))
    expect(screen.getByPlaceholderText('Search countries…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /RFM/ })).toBeNull() // menu RFM pindah ke kartu donat
  })
  it('switch bandingkan tahun lalu memakai palet aksen (bukan palet bawaan hitam)', () => {
    const { container } = renderWithProviders(
      <>
        <FilterBarV4 {...base} />
        <Switch.Root data-testid="default-switch"><Switch.Control /></Switch.Root>
        <Box data-testid="accent-ref" colorPalette="accent"><Switch.Root><Switch.Control /></Switch.Root></Box>
      </>,
    )
    const solid = (el: Element | null) => getComputedStyle(el as HTMLElement).getPropertyValue('--chakra-colors-color-palette-solid')
    const mine = solid(container.querySelector('[data-scope="switch"][data-part="root"]'))
    expect(mine).not.toBe('')
    expect(mine).not.toBe(solid(screen.getByTestId('default-switch')))
    expect(mine).toBe(solid(screen.getByTestId('accent-ref').querySelector('[data-part="root"]')))
  })
})
