import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockGraphql, renderWithProviders } from '../test/helpers'
import { PipelineDq } from './PipelineDq'

const run = (o: Record<string, unknown>) => ({ runId: 'r1', task: 'notify', status: 'SUCCESS', startedAt: '2026-11-23T14:10:28.852751Z', finishedAt: '2026-11-23T14:10:28.979524Z', raw: null, processed: null, rejected: null, ...o })
const RUNS = [
  run({}),
  run({ task: 'reconcile', startedAt: '2026-11-23T14:10:25Z', finishedAt: '2026-11-23T14:10:27Z' }),
  run({ task: 'clean_to_processed', startedAt: '2026-11-23T14:09:36Z', finishedAt: '2026-11-23T14:09:39Z', raw: 1067371, processed: 1000000, rejected: 67371 }),
  run({ runId: 'r0', task: 'notify', startedAt: '2026-11-20T10:00:00Z', finishedAt: '2026-11-20T10:01:00Z' }),
]
const DQ = [
  { runId: 'r1', checkName: 'lake_to_db_revenue', status: 'PASS', expected: '17068582.720000', actual: '17068582.72' },
  { runId: 'r1', checkName: 'quantity', status: 'FAIL', expected: '10608492', actual: '10608490' },
  { runId: 'r1', checkName: 'odd', status: 'WEIRD', expected: null, actual: null },
]
const ok = (runs: unknown[] = RUNS, dq: unknown[] = DQ) => (b: { query: string }) =>
  b.query.includes('pipelineRuns') ? { pipelineRuns: runs } : { dataQuality: dq }

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('PipelineDq', () => {
  it('menampilkan run terbaru dengan status berwarna+teks dan ringkasan dari angka API', async () => {
    mockGraphql(ok())
    renderWithProviders(<PipelineDq />)
    const latest = await screen.findByTestId('latest-run')
    expect(within(latest).getByText('r1')).toBeInTheDocument()
    expect(within(latest).getByText('SUCCESS')).toBeInTheDocument()
    expect(within(latest).getByText(/23 Nov 2026, 14:09:36 UTC/)).toBeInTheDocument()
    expect(within(latest).getByText(/Durasi/)).toHaveTextContent('53 detik')
    expect(screen.getByTestId('recon-summary')).toHaveTextContent('raw = processed + rejected: 1.067.371 = 1.000.000 + 67.371')
  })

  it('tabel run terbaru satu baris per run_id', async () => {
    mockGraphql(ok())
    renderWithProviders(<PipelineDq />)
    const table = await screen.findByRole('table', { name: 'Run terbaru' })
    expect(within(table).getAllByRole('row')).toHaveLength(3)
    expect(within(table).getByText('r0')).toBeInTheDocument()
  })

  it('baris DQ: PASS/FAIL, expected/actual sebagai string terformat, label run, ringkasan', async () => {
    mockGraphql(ok())
    renderWithProviders(<PipelineDq />)
    const t = await screen.findByRole('table', { name: 'Hasil kualitas data' })
    expect(within(t).getByText('17.068.582,72', { selector: 'td:nth-of-type(3)' })).toBeInTheDocument()
    expect(within(t).getByText('10.608.492')).toBeInTheDocument()
    expect(within(t).getByText('10.608.490')).toBeInTheDocument()
    expect(within(t).getByText('PASS')).toBeInTheDocument()
    expect(within(t).getByText('FAIL')).toBeInTheDocument()
    expect(within(t).getByText('WEIRD')).toBeInTheDocument()
    expect(within(t).getAllByText('tidak tersedia')).toHaveLength(2)
    expect(screen.getByTestId('dq-summary')).toHaveTextContent('Run r1')
    expect(screen.getByTestId('dq-summary')).toHaveTextContent('1 lulus, 1 gagal, 1 lainnya')
  })

  it('run FAILED tidak merusak halaman', async () => {
    mockGraphql(ok([run({ status: 'FAILED', task: 'extract_to_raw' })]))
    renderWithProviders(<PipelineDq />)
    const latest = await screen.findByTestId('latest-run')
    expect(within(latest).getByText('FAILED')).toBeInTheDocument()
    expect(within(latest).getByTestId('recon-summary')).toHaveTextContent('tidak tersedia')
  })

  it('run RUNNING: sedang berjalan, tanpa waktu selesai dan durasi', async () => {
    mockGraphql(ok([run({ status: 'RUNNING', finishedAt: null })]))
    renderWithProviders(<PipelineDq />)
    const latest = await screen.findByTestId('latest-run')
    expect(within(latest).getAllByText(/sedang berjalan/).length).toBeGreaterThan(0)
    expect(within(latest).queryByText(/Durasi/)).not.toBeInTheDocument()
    expect(within(latest).getByTestId('finished')).toHaveTextContent('sedang berjalan')
  })

  it('tanpa run: keadaan kosong', async () => {
    mockGraphql(ok([], DQ))
    renderWithProviders(<PipelineDq />)
    expect(await screen.findByText('Belum ada run pipeline')).toBeInTheDocument()
    expect(screen.queryByTestId('latest-run')).not.toBeInTheDocument()
  })

  it('DQ kosong (mis. runId tak dikenal): keadaan kosong', async () => {
    mockGraphql(ok(RUNS, []))
    renderWithProviders(<PipelineDq />)
    expect(await screen.findByText('Belum ada hasil kualitas data')).toBeInTheDocument()
    expect(screen.getByTestId('latest-run')).toBeInTheDocument()
  })

  it('galat API: pesan ramah + Coba lagi memuat ulang, tanpa detail server', async () => {
    let fail = true
    const fn = mockGraphql((b) => {
      if (fail) throw new Error('pq: secret detail')
      return ok()(b)
    })
    renderWithProviders(<PipelineDq />)
    const retry = (await screen.findAllByRole('button', { name: 'Coba lagi' }))[0]
    expect(document.body).not.toHaveTextContent('secret detail')
    const before = fn.mock.calls.length
    fail = false
    await userEvent.click(retry)
    expect(await screen.findByTestId('latest-run')).toBeInTheDocument()
    expect(fn.mock.calls.length).toBeGreaterThan(before)
  })

  it('tidak merender Customer ID atau data baris', async () => {
    mockGraphql(ok([run({ task: 'clean_to_processed', raw: 10, processed: 9, rejected: 1, customerId: '17850', invoice: 'INV-536365' })]))
    renderWithProviders(<PipelineDq />)
    await screen.findByTestId('latest-run')
    await waitFor(() => expect(screen.queryByText(/17850|INV-536365|Customer/i)).not.toBeInTheDocument())
  })
})
