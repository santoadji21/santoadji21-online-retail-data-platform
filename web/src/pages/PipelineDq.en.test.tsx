import { act, cleanup, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useLangStore } from '../i18n'
import { mockGraphql, renderWithLang } from '../test/helpers'
import { PipelineDq } from './PipelineDq'

const run = (o: Record<string, unknown>) => ({ runId: 'r1', task: 'notify_run', status: 'SUCCESS', startedAt: '2026-11-23T14:10:28Z', finishedAt: '2026-11-23T14:10:29Z', bronze: null, silver: null, quarantine: null, ...o })
const RUNS = [
  run({}),
  run({ task: 'build_silver', startedAt: '2026-11-23T14:09:36Z', finishedAt: '2026-11-23T14:09:39Z', bronze: 1067371, silver: 1000000, quarantine: 67371 }),
  run({ runId: 'r0', status: 'FAILED', startedAt: '2026-11-20T10:00:00Z', finishedAt: '2026-11-20T10:01:00Z' }),
]
const DQ = [
  { runId: 'r1', checkName: 'silver_lake_to_db_revenue', status: 'PASS', expected: '1707.5', actual: '1707.5' },
  { runId: 'r1', checkName: 'quantity', status: 'FAIL', expected: null, actual: '3' },
]
const ok = (runs: unknown[] = RUNS) => (b: { query: string }) => (b.query.includes('pipelineRuns') ? { pipelineRuns: runs } : { dataQuality: DQ })

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('PipelineDq (en)', () => {
  it('headings, headers, labels in English; data identifiers untouched', async () => {
    mockGraphql(ok())
    renderWithLang(<PipelineDq />, 'en')
    const latest = await screen.findByTestId('latest-run')
    expect(screen.getByRole('heading', { name: 'Latest run' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Run history' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Data quality' })).toBeInTheDocument()
    expect(latest).toHaveTextContent('Started: 23 Nov 2026, 14:09:36 UTC')
    expect(latest).toHaveTextContent('Last task: notify_run')
    expect(within(latest).getByText('SUCCESS')).toBeInTheDocument()
    expect(within(latest).getByTestId('span')).toHaveTextContent('Time span (including retries): 53 s (2 task rows, 0 retries)')
    expect(screen.getByTestId('recon-summary')).toHaveTextContent('Summary: bronze 1,067,371 · silver 1,000,000 · quarantine 67,371')
    const runs = screen.getByRole('table', { name: 'Run history' })
    for (const h of ['Run ID', 'Last task', 'Status', 'Started', 'Finished']) expect(within(runs).getByRole('columnheader', { name: h })).toBeInTheDocument()
    expect(within(runs).getByText('FAILED')).toBeInTheDocument()
    const dq = await screen.findByRole('table', { name: 'Data quality results' })
    for (const h of ['Check', 'Status', 'Expected', 'Actual']) expect(within(dq).getByRole('columnheader', { name: h })).toBeInTheDocument()
    expect(within(dq).getByText('silver_lake_to_db_revenue')).toBeInTheDocument()
    expect(within(dq).getByText('not available')).toBeInTheDocument()
    expect(screen.getByTestId('dq-summary')).toHaveTextContent('Run r1: 1 passed, 1 failed')
    expect(screen.getByText('Only the latest runs are shown (maximum 10).')).toBeInTheDocument()
  })

  it('running state in English', async () => {
    mockGraphql(ok([run({ status: 'RUNNING', finishedAt: null })]))
    renderWithLang(<PipelineDq />, 'en')
    const latest = await screen.findByTestId('latest-run')
    expect(within(latest).getByTestId('finished')).toHaveTextContent('Finished: in progress')
    expect(latest).toHaveTextContent('RUNNING (in progress)')
  })

  it('plurals: 1 task row / 1 retry vs 2 task rows / 0 retries', async () => {
    mockGraphql(ok([
      run({ task: 'ingest_bronze', startedAt: '2026-11-23T13:10:00Z', finishedAt: '2026-11-23T13:10:05Z' }),
      run({ task: 'ingest_bronze', status: 'FAILED', startedAt: '2026-11-23T13:00:00Z', finishedAt: '2026-11-23T13:00:05Z' }),
    ]))
    renderWithLang(<PipelineDq />, 'en')
    const latest = await screen.findByTestId('latest-run')
    expect(within(latest).getByTestId('span')).toHaveTextContent('(2 task rows, 1 retry)')
    cleanup()
    mockGraphql(ok([run({ startedAt: '2026-11-23T14:10:00Z', finishedAt: '2026-11-23T14:10:05Z' })]))
    renderWithLang(<PipelineDq />, 'en')
    expect(within(await screen.findByTestId('latest-run')).getByTestId('span')).toHaveTextContent('(1 task row, 0 retries)')
  })

  it('FAILED run with another task running: suffix is separated by a space', async () => {
    mockGraphql(ok([
      run({ task: 'build_gold', status: 'RUNNING', finishedAt: null, startedAt: '2026-11-23T14:00:00Z' }),
      run({ task: 'ingest_bronze', status: 'FAILED', startedAt: '2026-11-23T13:00:00Z', finishedAt: '2026-11-23T13:00:05Z' }),
    ]))
    renderWithLang(<PipelineDq />, 'en')
    const latest = await screen.findByTestId('latest-run')
    expect(latest.querySelector('p')?.textContent).toMatch(/FAILED in progress$/)
  })

  it('empty states in English', async () => {
    mockGraphql((b) => (b.query.includes('pipelineRuns') ? { pipelineRuns: [] } : { dataQuality: [] }))
    renderWithLang(<PipelineDq />, 'en')
    expect(await screen.findByText('No pipeline runs yet')).toBeInTheDocument()
    expect(screen.getByText('No data quality results yet')).toBeInTheDocument()
  })

  it('switches language at runtime without remount', async () => {
    mockGraphql(ok())
    renderWithLang(<PipelineDq />, 'id')
    const latest = await screen.findByTestId('latest-run')
    expect(latest).toHaveTextContent('Mulai: 23 Nov 2026')
    act(() => useLangStore.getState().setLang('en'))
    expect(screen.getByTestId('latest-run')).toBe(latest)
    expect(latest).toHaveTextContent('Started: 23 Nov 2026')
    expect(screen.getByRole('heading', { name: 'Latest run' })).toBeInTheDocument()
  })
})
