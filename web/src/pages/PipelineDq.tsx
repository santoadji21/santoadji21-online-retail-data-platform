import { Box, Heading, Stack, Text } from '@chakra-ui/react'
import { useMemo } from 'react'
import { DqTable } from '../components/DqTable'
import { QueryState } from '../components/QueryState'
import { RunsTable } from '../components/RunsTable'
import { StatusBadge } from '../components/StatusBadge'
import { useDataQualityQuery, usePipelineRunsQuery } from '../gql/hooks'
import { RUNS_FETCH_ROWS, count, formatDuration, formatTime, groupRuns, type RunGroup } from '../lib/pipeline'

/**
 * API mengembalikan satu baris per task (bukan per run). Diminta 100 baris (batas API) supaya run terbaru
 * lengkap, lalu dikelompokkan per run_id dan hanya 10 run teratas ditampilkan.
 */
const FETCH_ROWS = RUNS_FETCH_ROWS
const SHOW_RUNS = 10

function LatestRun({ run }: { run: RunGroup }) {
  const running = run.running
  const duration = formatDuration(run.startedAt, run.finishedAt)
  const s = run.summary
  return (
    <Box data-testid="latest-run" bg="bg.subtle" borderRadius="chip" p="4">
      <Stack gap="2">
        <Text>
          Run <b>{run.runId}</b> <StatusBadge status={run.status} />{running && run.status !== 'RUNNING' ? ' sedang berjalan' : ''}
        </Text>
        <Text>Mulai: {formatTime(run.startedAt)}</Text>
        <Text data-testid="finished">Selesai: {running ? 'sedang berjalan' : formatTime(run.finishedAt)}</Text>
        <Text>Task terakhir: {run.lastTask}</Text>
        {run.status === 'FAILED' && run.failedTasks.length > 0 && <Text color="delta.down.fg">gagal: {run.failedTasks.join(', ')}</Text>}
        {duration && (
          <Text data-testid="span">
            Rentang waktu (termasuk percobaan ulang): {duration} ({run.taskRows} baris task, {run.retries} percobaan ulang)
          </Text>
        )}
        {run.incomplete && <Text color="fg.muted">Data run ini mungkin tidak lengkap (terpotong jendela API).</Text>}
        <Text data-testid="recon-summary">
          Ringkasan:{' '}
          {s ? `raw ${count(s.raw)} · processed ${count(s.processed)} · rejected ${count(s.rejected)}` : 'tidak tersedia'}
        </Text>
      </Stack>
    </Box>
  )
}

export function PipelineDq() {
  const runs = usePipelineRunsQuery({ last: FETCH_ROWS })
  const dq = useDataQualityQuery({})
  // Jendela penuh (FETCH_ROWS baris) mungkin memotong run tertua; run itu ditandai (bukan dibuang).
  const groups = useMemo(() => {
    const rs = runs.data?.pipelineRuns ?? []
    const all = groupRuns(rs)
    // Yang mungkin terpotong: run yang memuat baris TERAKHIR jendela (terlama menurut urutan API).
    if (rs.length >= FETCH_ROWS) {
      const cut = all.find((g) => g.runId === rs[rs.length - 1].runId)
      if (cut) cut.incomplete = true
    }
    return all.slice(0, SHOW_RUNS)
  }, [runs.data])
  const latestRunId = groups[0]?.runId
  const rows = dq.data?.dataQuality ?? []
  const pass = rows.filter((r) => r.status === 'PASS').length
  const fail = rows.filter((r) => r.status === 'FAIL').length
  const other = rows.length - pass - fail

  return (
    <Stack gap="8">
      <Heading size="lg" color="fg.default">Pipeline & DQ</Heading>

      <Stack gap="3" as="section" aria-label="Run terbaru" bg="bg.panel" borderRadius="card" boxShadow="card" p="5">
        <Heading size="md" color="fg.default">Run terbaru</Heading>
        <QueryState isLoading={runs.isPending} error={runs.error} isEmpty={false} onRetry={() => void runs.refetch()}>
          {groups.length === 0 ? (
            <Text color="fg.muted">Belum ada run pipeline</Text>
          ) : (
            <>
              <LatestRun run={groups[0]} />
              <Heading size="sm" color="fg.default">Riwayat run</Heading>
              <RunsTable runs={groups} />
              <Text fontSize="sm" color="fg.muted">Hanya run terbaru yang ditampilkan (maksimal {SHOW_RUNS}).</Text>
            </>
          )}
        </QueryState>
      </Stack>

      <Stack gap="3" as="section" aria-label="Kualitas data" bg="bg.panel" borderRadius="card" boxShadow="card" p="5">
        <Heading size="md" color="fg.default">Kualitas data</Heading>
        <QueryState isLoading={dq.isPending} error={dq.error} isEmpty={false} onRetry={() => void dq.refetch()}>
          {rows.length === 0 ? (
            <Text color="fg.muted">Belum ada hasil kualitas data</Text>
          ) : (
            <>
              {latestRunId && rows[0].runId !== latestRunId && (
                <Text color="fg.muted">Hasil kualitas data untuk run {rows[0].runId}, bukan run terbaru</Text>
              )}
              <Text data-testid="dq-summary">
                Run {rows[0].runId}: {pass} lulus, {fail} gagal{other > 0 ? `, ${other} lainnya` : ''}
              </Text>
              <DqTable rows={rows} />
            </>
          )}
        </QueryState>
      </Stack>
    </Stack>
  )
}
