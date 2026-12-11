import { readFileSync } from 'node:fs'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockGraphql, renderWithProviders } from '../test/helpers'
import { PipelineDq } from './PipelineDq'

const run = (o: Record<string, unknown>) => ({ runId: 'r1', task: 'notify_run', status: 'SUCCESS', startedAt: '2026-11-23T14:10:28.852751Z', finishedAt: '2026-11-23T14:10:28.979524Z', bronze: null, silver: null, quarantine: null, ...o })
const RUNS = [
  run({}),
  run({ task: 'reconcile', startedAt: '2026-11-23T14:10:25Z', finishedAt: '2026-11-23T14:10:27Z' }),
  run({ task: 'build_silver', startedAt: '2026-11-23T14:09:36Z', finishedAt: '2026-11-23T14:09:39Z', bronze: 1067371, silver: 1000000, quarantine: 67371 }),
  run({ runId: 'r0', task: 'notify_run', startedAt: '2026-11-20T10:00:00Z', finishedAt: '2026-11-20T10:01:00Z' }),
]
const DQ = [
  { runId: 'r1', checkName: 'silver_lake_to_db_revenue', status: 'PASS', expected: '17068582.720000', actual: '17068582.72' },
  { runId: 'r1', checkName: 'quantity', status: 'FAIL', expected: '10608492', actual: '10608490' },
  { runId: 'r1', checkName: 'odd', status: 'WEIRD', expected: null, actual: null },
]
const ok = (runs: unknown[] = RUNS, dq: unknown[] = DQ) => (b: { query: string }) =>
  b.query.includes('pipelineRuns') ? { pipelineRuns: runs } : { dataQuality: dq }

type Call = [unknown, { body: string }]
const ops = (fn: ReturnType<typeof mockGraphql>) => {
  const out: Record<string, number> = {}
  for (const c of fn.mock.calls as unknown as Call[]) {
    const n = /query (\w+)/.exec(JSON.parse(c[1].body).query)![1]
    out[n] = (out[n] ?? 0) + 1
  }
  return out
}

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
    expect(within(latest).getByTestId('span')).toHaveTextContent('Rentang waktu (termasuk percobaan ulang): 53 detik')
    expect(within(latest).getByTestId('span')).toHaveTextContent('3 baris task, 0 percobaan ulang')
    expect(screen.getByTestId('recon-summary')).toHaveTextContent('bronze 1.067.371 · silver 1.000.000 · quarantine 67.371')
  })

  it('tabel run terbaru satu baris per run_id', async () => {
    mockGraphql(ok())
    renderWithProviders(<PipelineDq />)
    const table = await screen.findByRole('table', { name: 'Riwayat run' })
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
    mockGraphql(ok([run({ status: 'FAILED', task: 'ingest_bronze' })]))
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
    expect(within(latest).queryByTestId('span')).not.toBeInTheDocument()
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

  it('galat DQ saja: Coba lagi memuat ulang hanya query DQ', async () => {
    let failDq = true
    const fn = mockGraphql((b) => {
      if (b.query.includes('query DataQuality') && failDq) throw new Error('pq: secret detail')
      return ok()(b)
    })
    renderWithProviders(<PipelineDq />)
    await screen.findByTestId('latest-run')
    const retry = await screen.findByRole('button', { name: 'Coba lagi' })
    expect(document.body).not.toHaveTextContent('secret detail')
    expect(ops(fn)).toEqual({ PipelineRuns: 1, DataQuality: 1 })
    failDq = false
    await userEvent.click(retry)
    expect(await screen.findByRole('table', { name: 'Hasil kualitas data' })).toBeInTheDocument()
    expect(ops(fn)).toEqual({ PipelineRuns: 1, DataQuality: 2 })
  })

  it('galat run saja: Coba lagi memuat ulang hanya query run', async () => {
    let failRuns = true
    const fn = mockGraphql((b) => {
      if (b.query.includes('query PipelineRuns') && failRuns) throw new Error('boom')
      return ok()(b)
    })
    renderWithProviders(<PipelineDq />)
    await screen.findByRole('table', { name: 'Hasil kualitas data' })
    const retry = await screen.findByRole('button', { name: 'Coba lagi' })
    expect(ops(fn)).toEqual({ PipelineRuns: 1, DataQuality: 1 })
    failRuns = false
    await userEvent.click(retry)
    expect(await screen.findByTestId('latest-run')).toBeInTheDocument()
    expect(ops(fn)).toEqual({ PipelineRuns: 2, DataQuality: 1 })
  })

  it('field ekstra (customerId, invoice) dari server tidak pernah dirender', async () => {
    // Respons sengaja memuat field di luar query; halaman tidak boleh menampilkannya
    // (menjaga aturan: tanpa Customer ID / data baris, bahkan bila API berubah).
    mockGraphql(ok(
      [run({ task: 'build_silver', bronze: 10, silver: 9, quarantine: 1, customerId: '17850', invoice: 'INV-536365' })],
      [{ ...DQ[0], customerId: '17850', invoice: 'INV-536365' }],
    ))
    renderWithProviders(<PipelineDq />)
    await screen.findByRole('table', { name: 'Hasil kualitas data' })
    expect(document.body).not.toHaveTextContent(/17850|INV-536365|Customer/i)
  })

  it('dokumen GraphQL tidak meminta field Customer ID/baris', () => {
    for (const f of ['pipelineRuns', 'dataQuality']) {
      expect(readFileSync(`src/graphql/${f}.graphql`, 'utf8')).not.toMatch(/customer|invoice|description|country/i)
    }
  })

  it('task FAILED lalu task lain SUCCESS yang lebih baru: run FAILED dan menyebut task', async () => {
    mockGraphql(ok([
      run({ task: 'notify_run', startedAt: '2026-11-23T14:00:00Z', finishedAt: '2026-11-23T14:00:01Z' }),
      run({ task: 'ingest_bronze', status: 'FAILED', startedAt: '2026-11-23T13:00:00Z', finishedAt: '2026-11-23T13:00:05Z' }),
    ]))
    renderWithProviders(<PipelineDq />)
    const latest = await screen.findByTestId('latest-run')
    expect(within(latest).getByText('FAILED')).toBeInTheDocument()
    expect(latest).toHaveTextContent('gagal: ingest_bronze')
    expect(latest).toHaveTextContent('Task terakhir: notify')
  })

  it('task FAILED lalu dicoba ulang SUCCESS: run SUCCESS, retry dihitung', async () => {
    mockGraphql(ok([
      run({ task: 'ingest_bronze', startedAt: '2026-11-23T13:10:00Z', finishedAt: '2026-11-23T13:10:05Z' }),
      run({ task: 'ingest_bronze', status: 'FAILED', startedAt: '2026-11-23T13:00:00Z', finishedAt: '2026-11-23T13:00:05Z' }),
    ]))
    renderWithProviders(<PipelineDq />)
    const latest = await screen.findByTestId('latest-run')
    expect(within(latest).getByText('SUCCESS')).toBeInTheDocument()
    expect(latest).not.toHaveTextContent('gagal:')
    expect(within(latest).getByTestId('span')).toHaveTextContent('2 baris task, 1 percobaan ulang')
  })

  it('task RUNNING dengan task lain SUCCESS: run RUNNING', async () => {
    mockGraphql(ok([
      run({ task: 'build_gold', status: 'RUNNING', finishedAt: null, startedAt: '2026-11-23T14:00:00Z' }),
      run({ task: 'load_silver_to_pg', startedAt: '2026-11-23T13:00:00Z' }),
    ]))
    renderWithProviders(<PipelineDq />)
    const latest = await screen.findByTestId('latest-run')
    expect(within(latest).getByText(/RUNNING/)).toBeInTheDocument()
  })

  it('status tak dikenal ditampilkan apa adanya', async () => {
    mockGraphql(ok([
      run({ task: 'build_gold', status: 'SKIPPED', startedAt: '2026-11-23T14:00:00Z' }),
      run({ task: 'load_silver_to_pg', startedAt: '2026-11-23T13:00:00Z' }),
    ]))
    renderWithProviders(<PipelineDq />)
    const latest = await screen.findByTestId('latest-run')
    expect(within(latest).getByText('SKIPPED')).toBeInTheDocument()
  })

  it('jendela API penuh (100 baris): run tertua ditandai mungkin tidak lengkap + keterangan', async () => {
    const rows = [
      ...Array.from({ length: 50 }, (_, i) => run({ runId: 'new', task: `t${i}` })),
      ...Array.from({ length: 49 }, (_, i) => run({ runId: 'old', task: `t${i}` })),
      run({ runId: 'new', task: 'late-retry' }), // baris terakhir jendela milik 'new', bukan 'old'
    ]
    mockGraphql(ok(rows))
    renderWithProviders(<PipelineDq />)
    const table = await screen.findByRole('table', { name: 'Riwayat run' })
    const [, newRow, oldRow] = within(table).getAllByRole('row')
    expect(newRow).toHaveTextContent('mungkin tidak lengkap')
    expect(oldRow).not.toHaveTextContent('mungkin tidak lengkap')
    expect(screen.getByText(/hanya run terbaru yang ditampilkan/i)).toBeInTheDocument()
  })

  it('jendela API tidak penuh: tanpa penanda tidak lengkap', async () => {
    mockGraphql(ok())
    renderWithProviders(<PipelineDq />)
    await screen.findByRole('table', { name: 'Riwayat run' })
    expect(screen.queryByText(/mungkin tidak lengkap/)).not.toBeInTheDocument()
    expect(screen.getByText(/hanya run terbaru yang ditampilkan/i)).toBeInTheDocument()
  })

  it('run DQ berbeda dari run terbaru: catatan penjelasan; sama: tanpa catatan', async () => {
    mockGraphql(ok(RUNS, DQ.map((d) => ({ ...d, runId: 'other' }))))
    renderWithProviders(<PipelineDq />)
    expect(await screen.findByText('Hasil kualitas data untuk run other, bukan run terbaru')).toBeInTheDocument()
    cleanup()
    mockGraphql(ok())
    renderWithProviders(<PipelineDq />)
    await screen.findByRole('table', { name: 'Hasil kualitas data' })
    expect(screen.queryByText(/bukan run terbaru/)).not.toBeInTheDocument()
  })

  it('RUNNING basi lalu SUCCESS task sama: SUCCESS dengan waktu selesai dan rentang', async () => {
    mockGraphql(ok([
      run({ task: 'build_gold', startedAt: '2026-11-23T13:10:00Z', finishedAt: '2026-11-23T13:10:30Z' }),
      run({ task: 'build_gold', status: 'RUNNING', finishedAt: null, startedAt: '2026-11-23T13:00:00Z' }),
    ]))
    renderWithProviders(<PipelineDq />)
    const latest = await screen.findByTestId('latest-run')
    expect(within(latest).getByText('SUCCESS')).toBeInTheDocument()
    expect(within(latest).getByTestId('finished')).toHaveTextContent('23 Nov 2026, 13:10:30 UTC')
    expect(within(latest).getByTestId('span')).toHaveTextContent('10 menit 30 detik')
    const row = within(screen.getByRole('table', { name: 'Riwayat run' })).getAllByRole('row')[1]
    expect(row).toHaveTextContent('13:10:30 UTC')
    expect(row).not.toHaveTextContent('sedang berjalan')
  })

  it('baris terbaru RUNNING: sedang berjalan di kartu dan tabel, tanpa waktu selesai', async () => {
    mockGraphql(ok([
      run({ task: 'build_gold', status: 'RUNNING', finishedAt: null, startedAt: '2026-11-23T13:10:00Z' }),
      run({ task: 'build_gold', status: 'FAILED', startedAt: '2026-11-23T13:00:00Z', finishedAt: '2026-11-23T13:00:30Z' }),
    ]))
    renderWithProviders(<PipelineDq />)
    const latest = await screen.findByTestId('latest-run')
    expect(within(latest).getByTestId('finished')).toHaveTextContent('sedang berjalan')
    expect(within(latest).queryByTestId('span')).not.toBeInTheDocument()
    const row = within(screen.getByRole('table', { name: 'Riwayat run' })).getAllByRole('row')[1]
    expect(row).toHaveTextContent('sedang berjalan')
  })

  it('hanya status tak dikenal: nilai pertama apa adanya', async () => {
    mockGraphql(ok([
      run({ task: 'b', status: 'SKIPPED', startedAt: '2026-11-23T14:00:00Z' }),
      run({ task: 'a', status: 'QUEUED', startedAt: '2026-11-23T13:00:00Z' }),
    ]))
    renderWithProviders(<PipelineDq />)
    const latest = await screen.findByTestId('latest-run')
    expect(within(latest).getByText('SKIPPED')).toBeInTheDocument()
    expect(within(latest).queryByText('QUEUED')).not.toBeInTheDocument()
  })

  it('beberapa task FAILED ditulis bersama', async () => {
    mockGraphql(ok([
      run({ task: 'build_gold', status: 'FAILED', startedAt: '2026-11-23T14:00:00Z' }),
      run({ task: 'reconcile', status: 'FAILED', startedAt: '2026-11-23T13:00:00Z' }),
    ]))
    renderWithProviders(<PipelineDq />)
    expect(await screen.findByTestId('latest-run')).toHaveTextContent('gagal: build_gold, reconcile')
  })

  it('penanda terpotong ada pada run yang memuat baris TERAKHIR jendela, walau baris saling sisip', async () => {
    // r-a muncul pertama, r-b kedua; baris terakhir jendela milik r-a (percobaan ulang tersisip).
    const rows = [
      run({ runId: 'r-a', task: 'x' }),
      ...Array.from({ length: 49 }, (_, i) => run({ runId: 'r-b', task: `t${i}` })),
      ...Array.from({ length: 49 }, (_, i) => run({ runId: 'r-c', task: `u${i}` })),
      run({ runId: 'r-a', task: 'y' }),
    ]
    mockGraphql(ok(rows))
    renderWithProviders(<PipelineDq />)
    const table = await screen.findByRole('table', { name: 'Riwayat run' })
    const r = within(table).getAllByRole('row')
    const mark = r.filter((x) => /mungkin tidak lengkap/.test(x.textContent ?? ''))
    expect(mark).toHaveLength(1)
    expect(mark[0]).toHaveTextContent('r-a')
  })

  it('FAILED + task lain masih RUNNING: badge FAILED, nama task gagal, sedang berjalan, tanpa waktu selesai', async () => {
    mockGraphql(ok([
      run({ task: 'build_gold', status: 'RUNNING', finishedAt: null, startedAt: '2026-11-23T14:00:00Z' }),
      run({ task: 'ingest_bronze', status: 'FAILED', startedAt: '2026-11-23T13:00:00Z', finishedAt: '2026-11-23T13:00:05Z' }),
    ]))
    renderWithProviders(<PipelineDq />)
    const latest = await screen.findByTestId('latest-run')
    expect(within(latest).getByText('FAILED')).toBeInTheDocument()
    expect(latest).toHaveTextContent('gagal: ingest_bronze')
    expect(within(latest).getByTestId('finished')).toHaveTextContent('Selesai: sedang berjalan')
    expect(latest).not.toHaveTextContent('13:00:05')
    expect(within(latest).queryByTestId('span')).not.toBeInTheDocument()
    const row = within(screen.getByRole('table', { name: 'Riwayat run' })).getAllByRole('row')[1]
    expect(row).toHaveTextContent('FAILED')
    expect(row).toHaveTextContent('gagal: ingest_bronze')
    expect(row).toHaveTextContent('sedang berjalan')
    expect(row).not.toHaveTextContent('13:00:05')
  })
})
