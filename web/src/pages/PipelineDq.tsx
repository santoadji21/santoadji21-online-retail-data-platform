import { Box, Heading, Stack, Text } from '@chakra-ui/react'
import { useMemo } from 'react'
import { DqTable } from '../components/DqTable'
import { QueryState } from '../components/QueryState'
import { RunsTable } from '../components/RunsTable'
import { StatusBadge } from '../components/StatusBadge'
import { useDataQualityQuery, usePipelineRunsQuery } from '../gql/hooks'
import { count, formatDuration, formatTime, groupRuns, type RunGroup } from '../lib/pipeline'

/**
 * API mengembalikan satu baris per task (bukan per run). Diminta 100 baris (batas API) supaya run terbaru
 * lengkap, lalu dikelompokkan per run_id dan hanya 10 run teratas ditampilkan.
 */
const FETCH_ROWS = 100
const SHOW_RUNS = 10

function LatestRun({ run }: { run: RunGroup }) {
  const running = run.status === 'RUNNING'
  const duration = formatDuration(run.startedAt, run.finishedAt)
  const s = run.summary
  return (
    <Box data-testid="latest-run" borderWidth="1px" rounded="md" p="4">
      <Stack gap="2">
        <Text>
          Run <b>{run.runId}</b> <StatusBadge status={run.status} />
        </Text>
        <Text>Mulai: {formatTime(run.startedAt)}</Text>
        <Text data-testid="finished">Selesai: {running ? 'sedang berjalan' : formatTime(run.finishedAt)}</Text>
        {duration && <Text>Durasi: {duration}</Text>}
        <Text data-testid="recon-summary">
          raw = processed + rejected:{' '}
          {s ? `${count(s.raw)} = ${count(s.processed)} + ${count(s.rejected)}` : 'tidak tersedia'}
        </Text>
      </Stack>
    </Box>
  )
}

export function PipelineDq() {
  const runs = usePipelineRunsQuery({ last: FETCH_ROWS })
  const dq = useDataQualityQuery({})
  const groups = useMemo(() => groupRuns(runs.data?.pipelineRuns ?? []).slice(0, SHOW_RUNS), [runs.data])
  const rows = dq.data?.dataQuality ?? []
  const pass = rows.filter((r) => r.status === 'PASS').length
  const fail = rows.filter((r) => r.status === 'FAIL').length
  const other = rows.length - pass - fail

  return (
    <Stack gap="8">
      <Heading size="lg">Pipeline & DQ</Heading>

      <Stack gap="3" as="section" aria-label="Run terbaru">
        <Heading size="md">Run terbaru</Heading>
        <QueryState isLoading={runs.isPending} error={runs.error} isEmpty={false} onRetry={() => void runs.refetch()}>
          {groups.length === 0 ? (
            <Text color="fg.muted">Belum ada run pipeline</Text>
          ) : (
            <>
              <LatestRun run={groups[0]} />
              <Heading size="sm">Riwayat run</Heading>
              <RunsTable runs={groups} />
            </>
          )}
        </QueryState>
      </Stack>

      <Stack gap="3" as="section" aria-label="Kualitas data">
        <Heading size="md">Kualitas data</Heading>
        <QueryState isLoading={dq.isPending} error={dq.error} isEmpty={false} onRetry={() => void dq.refetch()}>
          {rows.length === 0 ? (
            <Text color="fg.muted">Belum ada hasil kualitas data</Text>
          ) : (
            <>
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
