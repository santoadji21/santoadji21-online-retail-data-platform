import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkGroup } from '../lib/pipeline'
import { mockGraphql, renderWithProviders } from '../test/helpers'
import { PipelineDq } from './PipelineDq'

const run = (o: Record<string, unknown>) => ({ runId: 'r1', task: 'notify_run', status: 'SUCCESS', startedAt: '2026-11-23T14:10:28.852751Z', finishedAt: '2026-11-23T14:10:28.979524Z', raw: null, processed: null, rejected: null, ...o })
const RUNS = [
  run({}),
  run({ task: 'build_silver', startedAt: '2026-11-23T14:09:36Z', finishedAt: '2026-11-23T14:09:39Z', raw: 1000, processed: 750, rejected: 250 }),
  run({ runId: 'r0', task: 'notify_run', startedAt: '2026-11-20T10:00:00Z', finishedAt: '2026-11-20T10:01:00Z' }),
  run({ runId: 'r-bad', task: 'ingest_bronze', status: 'FAILED', startedAt: '2026-11-19T10:00:00Z', finishedAt: '2026-11-19T10:00:05Z' }),
]
const DQ = [
  { runId: 'r1', checkName: 'lake_to_db_revenue', status: 'PASS', expected: '100', actual: '100' },
  { runId: 'r1', checkName: 'curated_daily_sales_revenue', status: 'PASS', expected: '100', actual: '100' },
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

  it('ringkasan baris: persen processed dan rejected terhadap raw, dan teks kalimat untuk pembaca layar', async () => {
    mockGraphql(ok())
    renderWithProviders(<PipelineDq />)
    const card = await screen.findByTestId('recon-summary')
    expect(card).toHaveTextContent('Processed · 75,0%')
    expect(card).toHaveTextContent('Rejected · 25,0%')
    expect(card).toHaveTextContent('Ringkasan: raw 1.000 · processed 750 · rejected 250')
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
    await userEvent.type(screen.getByTestId('dq-search'), 'curated')
    expect(within(screen.getByRole('table', { name: 'Hasil kualitas data' })).getAllByRole('row')).toHaveLength(2)
    await userEvent.clear(screen.getByTestId('dq-search'))
    await userEvent.type(screen.getByTestId('dq-search'), 'tidak-ada')
    expect(screen.getByTestId('dq-nomatch')).toHaveTextContent('Tidak ada pengecekan yang cocok')
    expect(screen.queryByRole('table', { name: 'Hasil kualitas data' })).not.toBeInTheDocument()
  })

  it('kode grup cek dari awalan nama', () => {
    expect(checkGroup('curated_country_summary_revenue')).toBe('CUR')
    expect(checkGroup('yearly_fiscal_revenue')).toBe('YR')
    expect(checkGroup('lake_to_db_rows')).toBe('LAKE')
    expect(checkGroup('staging_to_fact_rows')).toBe('STG')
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
