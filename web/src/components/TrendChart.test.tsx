import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useLangStore } from '../i18n'
import type { TrendPointData } from '../lib/chart'
import { renderWithLang, renderWithProviders } from '../test/helpers'
import { TrendChart } from './TrendChart'

const full: TrendPointData = { period: '2010-12', periodStart: '2010-12-01', periodEnd: '2010-12-31', revenue: '1000.50', orders: 7, units: 2, customers: 5, lastYearRevenue: '900.25', yoyPct: 11.13, isPartial: false }
const partial: TrendPointData = { period: '2011-12', periodStart: '2011-12-01', periodEnd: '2011-12-31', revenue: '500.00', orders: 3, units: 2, customers: 2, lastYearRevenue: null, yoyPct: null, isPartial: true }

const okLoader = async () => ({
  default: ({ ariaLabel }: { option: unknown; ariaLabel: string }) => <div data-testid="canvas" role="img" aria-label={ariaLabel} />,
})

afterEach(cleanup)

describe('TrendChart', () => {
  it('tombol Export tampil hanya bila exportCtx diberikan, dan nonaktif tanpa titik', async () => {
    renderWithProviders(<TrendChart points={[full]} grain="MONTH" compareLastYear={false} loader={okLoader} />)
    expect(screen.queryByRole('button', { name: 'Export tabel ini' })).not.toBeInTheDocument()
    cleanup()
    renderWithProviders(<TrendChart points={[full]} grain="MONTH" compareLastYear={false} loader={okLoader} exportCtx={{}} />)
    expect(screen.getByRole('button', { name: 'Export tabel ini' })).toBeEnabled()
    cleanup()
    renderWithProviders(<TrendChart points={[]} grain="MONTH" compareLastYear={false} loader={okLoader} exportCtx={{}} />)
    expect(screen.getByRole('button', { name: 'Export tabel ini' })).toBeDisabled()
  })
  it('ganti bahasa saat berjalan: opsi grafik (nama seri, tooltip, sumbu) dan deskripsi mengikuti', async () => {
    const seen: any[] = []
    const loader = async () => ({
      default: ({ option, ariaLabel }: { option: any; ariaLabel: string }) => {
        seen.push(option)
        return <div data-testid="canvas" role="img" aria-label={ariaLabel} />
      },
    })
    renderWithProviders(<TrendChart points={[full, partial]} grain="QUARTER" compareLastYear loader={loader} />)
    const canvas = await screen.findByTestId('canvas')
    expect(canvas.getAttribute('aria-label')).toContain('Grafik batang tren revenue Kuartal, 2 titik')
    expect(seen.at(-1).series.map((s: any) => s.name)).toEqual(['Revenue', 'Tahun lalu'])
    expect(seen.at(-1).tooltip.formatter([{ dataIndex: 0 }]).replace(/<[^>]+>/g, '')).toContain('Revenue: £1.000,50')
    act(() => useLangStore.getState().setLang('en'))
    await waitFor(() => expect(screen.getByTestId('canvas').getAttribute('aria-label')).toContain('Bar chart of quarterly revenue trend, 2 points'))
    expect(seen.at(-1).series.map((s: any) => s.name)).toEqual(['Revenue', 'Last year'])
    const tip = seen.at(-1).tooltip.formatter([{ dataIndex: 0 }]).replace(/<[^>]+>/g, '')
    expect(tip).toContain('Last year: £900.25')
    expect(tip).toContain('Revenue: £1,000.50')
  })

  it('chunk gagal dimuat: ErrorBoundary menampilkan pesan, Coba lagi memuat ulang', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let fail = true
    const loader = vi.fn(async () => {
      if (fail) throw new Error('ChunkLoadError')
      return okLoader()
    })
    renderWithProviders(<TrendChart points={[full]} grain="MONTH" compareLastYear={false} loader={loader} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Gagal memuat grafik')
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }))
    expect(await screen.findByTestId('canvas')).toBeInTheDocument()
    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('keterangan parsial hanya muncul bila ada titik parsial', async () => {
    const { unmount } = renderWithProviders(<TrendChart points={[full]} grain="MONTH" compareLastYear={false} loader={okLoader} />)
    await screen.findByTestId('canvas')
    expect(within(screen.getByRole('list', { name: 'Legenda grafik' })).queryByText('Parsial')).not.toBeInTheDocument()
    unmount()
    renderWithProviders(<TrendChart points={[full, partial]} grain="MONTH" compareLastYear={false} loader={okLoader} />)
    await screen.findByTestId('canvas')
    expect(within(screen.getByRole('list', { name: 'Legenda grafik' })).getByText('Parsial')).toBeInTheDocument()
  })

  it('aria-label deskriptif dari data', async () => {
    renderWithProviders(<TrendChart points={[full, partial]} grain="MONTH" compareLastYear={false} loader={okLoader} />)
    const img = await screen.findByTestId('canvas')
    const label = img.getAttribute('aria-label')!
    expect(label).toContain('Bulanan')
    expect(label).toContain('2 titik')
    expect(label).toContain('2010-12')
    expect(label).toContain('2011-12')
    expect(label).toContain('periode parsial')
  })

  it('tabel data alternatif: revenue, order, pelanggan, parsial, LY dan YoY', async () => {
    renderWithProviders(<TrendChart points={[full, partial]} grain="MONTH" compareLastYear loader={okLoader} />)
    await screen.findByTestId('canvas')
    await userEvent.click(screen.getByRole('button', { name: 'Tabel' }))
    const table = screen.getByRole('table', { name: 'Data tren dalam tabel' })
    const rows = within(table).getAllByRole('row')
    expect(rows).toHaveLength(3)
    expect(rows[1]).toHaveTextContent('£1.000,50')
    expect(rows[1]).toHaveTextContent('£900,25')
    expect(rows[1]).toHaveTextContent('11,13%')
    expect(rows[1]).toHaveTextContent('Tidak')
    expect(rows[2]).toHaveTextContent('Ya')
    expect(rows[2]).toHaveTextContent('tidak tersedia')
  })

  it('toggle Grafik/Tabel: bawaan grafik, tabel menggantikan grafik, aria-pressed mengikuti, kembali ke grafik', async () => {
    renderWithProviders(<TrendChart points={[full, partial]} grain="MONTH" compareLastYear={false} loader={okLoader} />)
    await screen.findByTestId('canvas')
    const group = screen.getByRole('group', { name: 'Tampilan data' })
    const chartBtn = within(group).getByRole('button', { name: 'Grafik' })
    const tableBtn = within(group).getByRole('button', { name: 'Tabel' })
    expect(chartBtn).toHaveAttribute('aria-pressed', 'true')
    expect(tableBtn).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('table')).toBeNull()
    await userEvent.click(tableBtn)
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.queryByTestId('canvas')).toBeNull()
    expect(tableBtn).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(chartBtn)
    expect(await screen.findByTestId('canvas')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('tabel: baris selang-seling (belang) dan kolom Revenue tebal', async () => {
    renderWithProviders(<TrendChart points={[full, partial, { ...full, period: '2012-01' }]} grain="MONTH" compareLastYear={false} loader={okLoader} />)
    await screen.findByTestId('canvas')
    await userEvent.click(screen.getByRole('button', { name: 'Tabel' }))
    const table = screen.getByRole('table')
    expect(table).toHaveAttribute('data-striped')
    const cells = [...table.querySelectorAll<HTMLElement>('td[data-col="revenue"]')]
    expect(cells).toHaveLength(3)
    for (const c of cells) expect(Number(getComputedStyle(c).fontWeight)).toBeGreaterThanOrEqual(600)
    const rows = [...table.querySelectorAll('tbody tr')]
    expect(getComputedStyle(rows[1].querySelector('td')!).backgroundColor).not.toBe(getComputedStyle(rows[0].querySelector('td')!).backgroundColor)
  })

  it('tabel: mengisi sisa tinggi kartu (minimal 480 px, sama dengan grafik) dengan gulir sendiri, kepala tabel menempel', async () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ ...full, period: `2010-W${i + 1}` }))
    renderWithProviders(<TrendChart points={many} grain="WEEK_RETAIL" compareLastYear={false} loader={okLoader} />)
    await screen.findByTestId('canvas')
    await userEvent.click(screen.getByRole('button', { name: 'Tabel' }))
    const box = screen.getByTestId('trend-table-scroll')
    const wrap = screen.getByTestId('trend-table-box')
    // pembungkus menentukan tinggi (min 480 px, mengisi sisa kartu); area gulir absolut tidak memengaruhi tinggi kartu
    expect(getComputedStyle(wrap).minHeight).toBe('480px')
    expect(getComputedStyle(wrap).flexGrow).toBe('1')
    expect(getComputedStyle(box).position).toBe('absolute')
    expect(getComputedStyle(box).overflowY).toBe('auto')
    expect(box).toHaveAttribute('tabindex', '0')
    expect(getComputedStyle(screen.getAllByRole('columnheader')[0]).position).toBe('sticky')
    expect(screen.getAllByRole('row')).toHaveLength(61)
  })

  it('legenda bisa diklik: sembunyikan/tampilkan Revenue, Parsial, Rata-rata, Tahun lalu', async () => {
    const seen: any[] = []
    const loader = async () => ({ default: ({ option, ariaLabel }: { option: any; ariaLabel: string }) => { seen.push(option); return <div data-testid="canvas" role="img" aria-label={ariaLabel} /> } })
    renderWithProviders(<TrendChart points={[full, partial]} grain="MONTH" compareLastYear loader={loader} />)
    await screen.findByTestId('canvas')
    const legend = screen.getByRole('list', { name: 'Legenda grafik' })
    const btn = (n: string) => within(legend).getByRole('button', { name: n })
    for (const n of ['Revenue', 'Parsial', 'Rata-rata', 'Tahun lalu']) expect(btn(n)).toHaveAttribute('aria-pressed', 'true')
    const last = () => seen.at(-1)
    expect(last().series).toHaveLength(2)
    await userEvent.click(btn('Tahun lalu'))
    expect(btn('Tahun lalu')).toHaveAttribute('aria-pressed', 'false')
    await waitFor(() => expect(last().series).toHaveLength(1))
    await userEvent.click(btn('Rata-rata'))
    await waitFor(() => expect(last().series[0].markLine).toBeUndefined())
    await userEvent.click(btn('Parsial'))
    await waitFor(() => expect(last().series[0].data[1]).toBeNull())
    expect(last().series[0].data[0]).not.toBeNull()
    await userEvent.click(btn('Revenue'))
    await waitFor(() => expect(last().series[0].data[0]).toBeNull())
    await userEvent.click(btn('Revenue'))
    await waitFor(() => expect(last().series[0].data[0]).not.toBeNull())
    await userEvent.click(btn('Tahun lalu'))
    await waitFor(() => expect(last().series).toHaveLength(2))
  })

  it('legenda Revenue, Rata-rata, dan Tahun lalu hanya saat toggle aktif', async () => {
    const { unmount } = renderWithProviders(<TrendChart points={[full]} grain="MONTH" compareLastYear={false} loader={okLoader} />)
    await screen.findByTestId('canvas')
    const legend = screen.getByRole('list', { name: 'Legenda grafik' })
    expect(within(legend).getByText('Revenue')).toBeInTheDocument()
    expect(within(legend).getByText('Rata-rata')).toBeInTheDocument()
    expect(within(legend).queryByText('Tahun lalu')).not.toBeInTheDocument()
    unmount()
    renderWithProviders(<TrendChart points={[full]} grain="MONTH" compareLastYear loader={okLoader} />)
    await screen.findByTestId('canvas')
    expect(within(screen.getByRole('list', { name: 'Legenda grafik' })).getByText('Tahun lalu')).toBeInTheDocument()
  })

  it('judul kartu mengikuti grain dan total opsional ditampilkan', async () => {
    const { unmount } = renderWithProviders(<TrendChart points={[full]} grain="QUARTER" compareLastYear={false} total="£17,07M" loader={okLoader} />)
    await screen.findByTestId('canvas')
    expect(screen.getByRole('heading', { name: 'Revenue per kuartal' })).toBeInTheDocument()
    expect(screen.getByText('£17,07M')).toBeInTheDocument()
    unmount()
    renderWithProviders(<TrendChart points={[full]} grain="YEAR" compareLastYear={false} loader={okLoader} />)
    await screen.findByTestId('canvas')
    expect(screen.getByRole('heading', { name: 'Revenue per tahun' })).toBeInTheDocument()
  })

  it('legenda: role list eksplisit; "Rata-rata" hanya bila ada titik', async () => {
    const { unmount } = renderWithProviders(<TrendChart points={[full]} grain="MONTH" compareLastYear={false} loader={okLoader} />)
    await screen.findByTestId('canvas')
    const ul = screen.getByRole('list', { name: 'Legenda grafik' })
    expect(ul.getAttribute('role')).toBe('list')
    expect(within(ul).getByText('Rata-rata')).toBeInTheDocument()
    unmount()
    renderWithProviders(<TrendChart points={[]} grain="MONTH" compareLastYear={false} loader={okLoader} />)
    const ul2 = screen.getByRole('list', { name: 'Legenda grafik' })
    expect(within(ul2).queryByText('Rata-rata')).not.toBeInTheDocument()
  })

  it('legenda di header kartu (baris yang sama dengan judul dan total), bukan di bawah grafik', async () => {
    renderWithProviders(<TrendChart points={[full]} grain="MONTH" compareLastYear total="£17,07M" loader={okLoader} />)
    const canvas = await screen.findByTestId('canvas')
    const header = screen.getByTestId('trend-header')
    const ul = screen.getByRole('list', { name: 'Legenda grafik' })
    expect(header.contains(ul)).toBe(true)
    expect(header.contains(screen.getByRole('heading', { name: 'Revenue per bulan' }))).toBe(true)
    expect(header.contains(screen.getByText('£17,07M'))).toBe(true)
    expect(header.contains(canvas)).toBe(false)
  })

  it('en: caption, legenda, tabel, dan tombol coba lagi berbahasa Inggris', async () => {
    renderWithLang(<TrendChart points={[full, partial]} grain="QUARTER" compareLastYear loader={okLoader} />, 'en')
    expect(screen.getByRole('heading', { name: 'Revenue per quarter' })).toBeInTheDocument()
    const legend = screen.getByRole('list', { name: 'Chart legend' })
    for (const l of ['Revenue', 'Partial', 'Average', 'Last year']) expect(within(legend).getByText(l)).toBeInTheDocument()
    expect((await screen.findByTestId('canvas')).getAttribute('aria-label')).toBe('Bar chart of quarterly revenue trend, 2 points, from 2010-12 to 2011-12. Includes a partial period.')
    await userEvent.click(screen.getByRole('button', { name: 'Table' }))
    expect(screen.getByRole('table', { name: 'Trend data table' })).toBeInTheDocument()
    expect(screen.getAllByText('not available').length).toBeGreaterThan(0)
    expect(screen.getAllByText('1,000.50', { exact: false }).length).toBeGreaterThan(0)
  })

  it('DAY dan WEEK_RETAIL: caption, deskripsi, dan tabel dengan LY/YoY null', async () => {
    const wk: TrendPointData = { ...partial, period: '2011-W45', periodStart: '2011-11-06', periodEnd: '2011-11-12', lastYearRevenue: null, yoyPct: null }
    renderWithProviders(<TrendChart points={[wk]} grain="WEEK_RETAIL" compareLastYear loader={okLoader} />)
    expect(screen.getByRole('heading', { name: 'Revenue per minggu retail' })).toBeInTheDocument()
    expect((await screen.findByTestId('canvas')).getAttribute('aria-label')).toContain('Mingguan')
    await userEvent.click(screen.getByRole('button', { name: 'Tabel' }))
    expect(screen.getByText('2011-W45')).toBeInTheDocument()
    expect(screen.getAllByText('tidak tersedia').length).toBeGreaterThan(0)
    cleanup()
    renderWithLang(<TrendChart points={[{ ...wk, period: '2011-11-09' }]} grain="DAY" compareLastYear={false} loader={okLoader} />, 'en')
    expect(screen.getByRole('heading', { name: 'Revenue per day' })).toBeInTheDocument()
  })

  it('en: kegagalan memuat grafik', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderWithLang(<TrendChart points={[full]} grain="MONTH" compareLastYear={false} loader={async () => { throw new Error('x') }} />, 'en')
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the chart')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('ganti bahasa saat berjalan merender ulang tanpa remount', async () => {
    renderWithProviders(<TrendChart points={[full]} grain="MONTH" compareLastYear={false} loader={okLoader} />)
    const canvas = await screen.findByTestId('canvas')
    expect(screen.getByRole('heading', { name: 'Revenue per bulan' })).toBeInTheDocument()
    act(() => useLangStore.getState().setLang('en'))
    expect(screen.getByRole('heading', { name: 'Revenue per month' })).toBeInTheDocument()
    expect(screen.getByTestId('canvas')).toBe(canvas)
    expect(canvas.getAttribute('aria-label')).toContain('monthly')
  })
})
