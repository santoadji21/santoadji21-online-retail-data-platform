import { describe, expect, it } from 'vitest'
import { dqTable } from './pipeline'

const rows = [
  { runId: 'airflow-manual__2011-12-09T00_00_00_00_00', checkName: 'rows_raw_eq_processed_plus_rejected', status: 'PASS', expected: '1067371', actual: '1067371' },
  { runId: 'airflow-manual__2011-12-09T00_00_00_00_00', checkName: 'revenue_fact_vs_processed', status: 'FAIL', expected: '17068582.72', actual: null },
]
const now = new Date('2026-12-11T10:30:00Z')

describe('dqTable', () => {
  const t = dqTable(rows, { lang: 'id', now })
  it('baris dan kolom sesuai layar; nilai null tetap null', () => {
    expect(t.title).toBe('Hasil pengecekan kualitas data')
    expect(t.filename).toBe('retail-pipeline-dq')
    expect(t.rows).toHaveLength(2)
    expect(t.rows[0]).toEqual({ check: 'rows_raw_eq_processed_plus_rejected', status: 'PASS', expected: '1067371', actual: '1067371' })
    expect(t.rows[1].actual).toBeNull()
  })
  it('meta memuat run id dan rentang data', () => {
    expect(t.meta).toContainEqual({ label: 'Run', value: 'airflow-manual__2011-12-09T00_00_00_00_00' })
    expect(t.meta).toContainEqual({ label: 'Rentang data', value: '2009-12-01 - 2011-12-09' })
  })
  it('tanpa baris: meta tanpa run, bahasa Inggris mengikuti', () => {
    const en = dqTable([], { lang: 'en', now })
    expect(en.title).toBe('Data quality check results')
    expect(en.meta.some((m) => m.label === 'Run')).toBe(false)
  })
})
