import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkGroup } from '../lib/pipeline'
import { mockGraphql, renderWithProviders } from '../test/helpers'
import { PipelineDq } from './PipelineDq'

const run = (o: Record<string, unknown>) => ({ runId: 'r1', task: 'notify_run', status: 'SUCCESS', startedAt: '2026-11-23T14:10:28.852751Z', finishedAt: '2026-11-23T14:10:28.979524Z', bronze: null, silver: null, quarantine: null, ...o })
const RUNS = [
  run({}),
  run({ task: 'build_silver', startedAt: '2026-11-23T14:09:36Z', finishedAt: '2026-11-23T14:09:39Z', bronze: 1000, silver: 750, quarantine: 250 }),
  run({ runId: 'r0', task: 'notify_run', startedAt: '2026-11-20T10:00:00Z', finishedAt: '2026-11-20T10:01:00Z' }),
  run({ runId: 'r-bad', task: 'ingest_bronze', status: 'FAILED', startedAt: '2026-11-19T10:00:00Z', finishedAt: '2026-11-19T10:00:05Z' }),
]
const DQ = [
  { runId: 'r1', checkName: 'silver_lake_to_db_revenue', status: 'PASS', expected: '100', actual: '100' },
  { runId: 'r1', checkName: 'gold_daily_sales_revenue', status: 'PASS', expected: '100', actual: '100' },
  { runId: 'r1', checkName: 'quantity', status: 'FAIL', expected: '10', actual: '9' },
  { runId: 'r1', checkName: 'odd', status: 'WEIRD', expected: null, actual: null },
]
const ok = () => (b: { query: string }) => (b.query.includes('pipelineRuns') ? { pipelineRuns: RUNS } : { dataQuality: DQ })

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('Pipeline & DQ (redesain)', () => {
  it('judul halaman, waktu diperbarui dari run terbaru, dan jumlah run sukses', async () => {
    mockGraphql(ok())
    renderWithProviders(<PipelineDq />)
    expect(screen.getByRole('heading', { level: 1, name: 'Pipeline & DQ' })).toBeInTheDocument()
    expect(await screen.findByText('Diperbarui 23 Nov 2026, 14:10:28 UTC')).toBeInTheDocument()
    expect(screen.getByText('2 dari 3 sukses')).toBeInTheDocument() // r1 dan r0 sukses, r-bad gagal
  })

  it('ringkasan baris: persen silver dan quarantine terhadap bronze, dan teks kalimat untuk pembaca layar', async () => {
    mockGraphql(ok())
    renderWithProviders(<PipelineDq />)
    const card = await screen.findByTestId('recon-summary')
    expect(card).toHaveTextContent('Silver · 75,0%')
    expect(card).toHaveTextContent('Quarantine · 25,0%')
    expect(card).toHaveTextContent('Ringkasan: bronze 1.000 · silver 750 · quarantine 250')
  })

  it('cincin skor menampilkan persen lulus dari semua pengecekan', async () => {
    mockGraphql(ok())
    renderWithProviders(<PipelineDq />)
    const ring = await screen.findByTestId('dq-ring')
    expect(ring).toHaveTextContent('50%') // 2 dari 4 lulus
  })

  it('tab saring berisi hitungan dan menyaring Lulus/Gagal; status lain hanya di Semua', async () => {
    mockGraphql(ok())
    renderWithProviders(<PipelineDq />)
    const table = await screen.findByRole('table', { name: 'Hasil kualitas data' })
    const filter = screen.getByTestId('dq-filter')
    expect(within(filter).getByRole('button', { name: 'Semua (4)' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(table).getAllByRole('row')).toHaveLength(5)
    await userEvent.click(within(filter).getByRole('button', { name: 'Lulus (2)' }))
    expect(within(screen.getByRole('table', { name: 'Hasil kualitas data' })).getAllByRole('row')).toHaveLength(3)
    expect(screen.queryByText('quantity')).not.toBeInTheDocument()
    await userEvent.click(within(filter).getByRole('button', { name: 'Gagal (1)' }))
    expect(screen.getByText('quantity')).toBeInTheDocument()
    expect(screen.queryByText('odd')).not.toBeInTheDocument()
  })

  it('pencarian menyaring menurut nama cek; tanpa hasil menampilkan pesan', async () => {
    mockGraphql(ok())
    renderWithProviders(<PipelineDq />)
    await screen.findByRole('table', { name: 'Hasil kualitas data' })
    await userEvent.type(screen.getByTestId('dq-search'), 'gold_')
    expect(within(screen.getByRole('table', { name: 'Hasil kualitas data' })).getAllByRole('row')).toHaveLength(2)
    await userEvent.clear(screen.getByTestId('dq-search'))
    await userEvent.type(screen.getByTestId('dq-search'), 'tidak-ada')
    expect(screen.getByTestId('dq-nomatch')).toHaveTextContent('Tidak ada pengecekan yang cocok')
    expect(screen.queryByRole('table', { name: 'Hasil kualitas data' })).not.toBeInTheDocument()
  })

  it('kode grup cek dari awalan nama', () => {
    expect(checkGroup('gold_country_summary_revenue')).toBe('GOLD')
    expect(checkGroup('yearly_fiscal_revenue')).toBe('YR')
    expect(checkGroup('silver_lake_to_db_rows')).toBe('LAKE')
    expect(checkGroup('bronze_lake_to_db_rows')).toBe('LAKE')
    expect(checkGroup('quarantine_lake_to_db_rows')).toBe('LAKE')
    expect(checkGroup('bronze_to_silver_db_rows')).toBe('CORE')
    expect(checkGroup('silver_to_fact_rows')).toBe('SLV')
    expect(checkGroup('calendar_coverage')).toBe('CAL')
    expect(checkGroup('quantity')).toBe('CORE')
  })

  it('bahasa Inggris: label tab, cari, dan ringkasan sukses', async () => {
    mockGraphql(ok())
    renderWithProviders(<PipelineDq />, 'en')
    expect(await screen.findByText('2 of 3 succeeded')).toBeInTheDocument()
    expect(within(screen.getByTestId('dq-filter')).getByRole('button', { name: 'Passed (2)' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Search checks…')).toBeInTheDocument()
    expect(screen.getByText('Updated 23 Nov 2026, 14:10:28 UTC')).toBeInTheDocument()
  })
})
