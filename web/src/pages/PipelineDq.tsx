import { Box, Flex, Heading, Stack, Text } from '@chakra-ui/react'
import { useMemo } from 'react'
import { DqSection } from '../components/pipeline/DqSection'
import { LatestRunCard, RowSummaryCard } from '../components/pipeline/LatestRunCard'
import { QueryState } from '../components/QueryState'
import { RunsTable } from '../components/RunsTable'
import { useT } from '../i18n'
import { useDataQualityQuery, usePipelineRunsQuery } from '../gql/hooks'
import { RUNS_FETCH_ROWS, formatTime, groupRuns } from '../lib/pipeline'

/**
 * API mengembalikan satu baris per task (bukan per run). Diminta 100 baris (batas API) supaya run terbaru
 * lengkap, lalu dikelompokkan per run_id dan hanya 10 run teratas ditampilkan.
 */
const FETCH_ROWS = RUNS_FETCH_ROWS
const SHOW_RUNS = 10

const CARD = { borderRadius: 'card', bg: 'bg.panel', boxShadow: 'card' } as const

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
  const latest = groups[0]
  const rows = dq.data?.dataQuality ?? []
  const pass = rows.filter((r) => r.status === 'PASS').length
  const fail = rows.filter((r) => r.status === 'FAIL').length
  const other = rows.length - pass - fail
  const okRuns = groups.filter((g) => g.status === 'SUCCESS').length
  // "Diperbarui": waktu terakhir yang diketahui dari run terbaru (selesai, atau mulai bila masih berjalan).
  const updatedAt = latest ? latest.finishedAt ?? latest.startedAt : null

  return (
    <Stack gap="5">
      <Flex justify="space-between" align="flex-end" wrap="wrap" gap="3">
        <Heading as="h1" fontSize="3xl" fontWeight="semibold" letterSpacing="-0.02em" color="fg.default">{t('pipeline.pageTitle')}</Heading>
        {updatedAt && <Text fontSize="13px" color="fg.muted">{t('pipeline.updated', { time: formatTime(updatedAt) })}</Text>}
      </Flex>

      <QueryState isLoading={runs.isPending} error={runs.error} isEmpty={false} onRetry={() => void runs.refetch()}>
        {groups.length === 0 ? (
          <Text color="fg.muted">{t('pipeline.noRuns')}</Text>
        ) : (
          <>
            <Flex data-testid="latest-run" wrap="wrap" gap="4" align="stretch">
              <LatestRunCard run={groups[0]} />
              <RowSummaryCard run={groups[0]} />
            </Flex>

            <Stack as="section" aria-label={t('pipeline.historyHeading')} gap="4" p={{ base: '5', md: '6' }} {...CARD}>
              <Flex justify="space-between" align="flex-end" wrap="wrap" gap="2">
                <Box>
                  <Heading as="h2" fontSize="lg" fontWeight="semibold" color="fg.default">{t('pipeline.historyHeading')}</Heading>
                  <Text fontSize="13px" color="fg.muted">{t('pipeline.runsLimit', { max: SHOW_RUNS })}</Text>
                </Box>
                <Box as="span" px="3" py="1" borderRadius="pill" bg="delta.up.bg" color="delta.up.fg" fontSize="13px" fontWeight="semibold">
                  {t('pipeline.successCount', { ok: okRuns, total: groups.length })}
                </Box>
              </Flex>
              <RunsTable runs={groups} />
            </Stack>
          </>
        )}
      </QueryState>

      <QueryState isLoading={dq.isPending} error={dq.error} isEmpty={false} onRetry={() => void dq.refetch()}>
        {rows.length === 0 ? (
          <Stack as="section" aria-label={t('pipeline.dqSection')} gap="3" p={{ base: '5', md: '6' }} {...CARD}>
            <Heading as="h2" fontSize="lg" fontWeight="semibold" color="fg.default">{t('pipeline.dqHeading')}</Heading>
            <Text color="fg.muted">{t('pipeline.noDq')}</Text>
          </Stack>
        ) : (
          <DqSection
            rows={rows}
            pass={pass}
            fail={fail}
            other={other}
            otherRunNote={latest && rows[0].runId !== latest.runId ? t('pipeline.dqOtherRun', { runId: rows[0].runId }) : undefined}
          />
        )}
      </QueryState>
    </Stack>
  )
}
