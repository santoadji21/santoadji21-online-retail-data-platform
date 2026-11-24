import { Box, Heading, Stack, Text } from '@chakra-ui/react'
import { useMemo } from 'react'
import { DqTable } from '../components/DqTable'
import { QueryState } from '../components/QueryState'
import { RunsTable } from '../components/RunsTable'
import { StatusBadge } from '../components/StatusBadge'
import { useT } from '../i18n'
import { useDataQualityQuery, usePipelineRunsQuery } from '../gql/hooks'
import { RUNS_FETCH_ROWS, count, formatDuration, formatTime, groupRuns, type RunGroup } from '../lib/pipeline'

/**
 * API mengembalikan satu baris per task (bukan per run). Diminta 100 baris (batas API) supaya run terbaru
 * lengkap, lalu dikelompokkan per run_id dan hanya 10 run teratas ditampilkan.
 */
const FETCH_ROWS = RUNS_FETCH_ROWS
const SHOW_RUNS = 10

function LatestRun({ run }: { run: RunGroup }) {
  const t = useT()
  const running = run.running
  const duration = formatDuration(run.startedAt, run.finishedAt)
  const s = run.summary
  return (
    <Box data-testid="latest-run" bg="bg.subtle" borderRadius="chip" p="4">
      <Stack gap="2">
        <Text>
          {t('pipeline.runLabel')} <b>{run.runId}</b> <StatusBadge status={run.status} />{running && run.status !== 'RUNNING' ? ` ${t('pipeline.runningSuffix')}` : ''}
        </Text>
        <Text>{t('pipeline.started', { time: formatTime(run.startedAt) })}</Text>
        <Text data-testid="finished">{t('pipeline.finished', { time: running ? t('pipeline.running') : formatTime(run.finishedAt) })}</Text>
        <Text>{t('pipeline.lastTask', { task: run.lastTask })}</Text>
        {run.status === 'FAILED' && run.failedTasks.length > 0 && <Text color="delta.down.fg">{t('pipeline.failedTasks', { tasks: run.failedTasks.join(', ') })}</Text>}
        {duration && (
          <Text data-testid="span">
            {t('pipeline.span', {
              duration,
              rows: t.n('pipeline.taskRows', run.taskRows),
              retries: t.n('pipeline.retries', run.retries),
            })}
          </Text>
        )}
        {run.incomplete && <Text color="fg.muted">{t('pipeline.incompleteNote')}</Text>}
        <Text data-testid="recon-summary">
          {t('pipeline.summary', {
            value: s
              ? t('pipeline.reconValue', { raw: count(s.raw), processed: count(s.processed), rejected: count(s.rejected) })
              : t('pipeline.na'),
          })}
        </Text>
      </Stack>
    </Box>
  )
}

export function PipelineDq() {
  const t = useT()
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
      <Heading size="lg" color="fg.default">{t('pipeline.pageTitle')}</Heading>

      <Stack gap="3" as="section" aria-label={t('pipeline.latestRunSection')} bg="bg.panel" borderRadius="card" boxShadow="card" p="5">
        <Heading size="md" color="fg.default">{t('pipeline.latestRunHeading')}</Heading>
        <QueryState isLoading={runs.isPending} error={runs.error} isEmpty={false} onRetry={() => void runs.refetch()}>
          {groups.length === 0 ? (
            <Text color="fg.muted">{t('pipeline.noRuns')}</Text>
          ) : (
            <>
              <LatestRun run={groups[0]} />
              <Heading size="sm" color="fg.default">{t('pipeline.historyHeading')}</Heading>
              <RunsTable runs={groups} />
              <Text fontSize="sm" color="fg.muted">{t('pipeline.runsLimit', { max: SHOW_RUNS })}</Text>
            </>
          )}
        </QueryState>
      </Stack>

      <Stack gap="3" as="section" aria-label={t('pipeline.dqSection')} bg="bg.panel" borderRadius="card" boxShadow="card" p="5">
        <Heading size="md" color="fg.default">{t('pipeline.dqHeading')}</Heading>
        <QueryState isLoading={dq.isPending} error={dq.error} isEmpty={false} onRetry={() => void dq.refetch()}>
          {rows.length === 0 ? (
            <Text color="fg.muted">{t('pipeline.noDq')}</Text>
          ) : (
            <>
              {latestRunId && rows[0].runId !== latestRunId && (
                <Text color="fg.muted">{t('pipeline.dqOtherRun', { runId: rows[0].runId })}</Text>
              )}
              <Text data-testid="dq-summary">
                {t('pipeline.dqSummary', { runId: rows[0].runId, pass, fail, other: other > 0 ? t('pipeline.dqOther', { n: other }) : '' })}
              </Text>
              <DqTable rows={rows} />
            </>
          )}
        </QueryState>
      </Stack>
    </Stack>
  )
}
