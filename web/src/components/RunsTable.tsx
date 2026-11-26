import { Box, Table } from '@chakra-ui/react'
import { useT } from '../i18n'
import { formatTime, type RunGroup } from '../lib/pipeline'
import { zebraCell, zebraHead, zebraTable } from './pipeline/rowStyle'
import { StatusBadge } from './StatusBadge'

/** Satu baris per run_id: status turunan dari baris terbaru per task. Bergulir horizontal di layar sempit. */
export function RunsTable({ runs }: { runs: RunGroup[] }) {
  const t = useT()
  return (
    <Box overflowX="auto">
      <Table.Root size="sm" aria-label={t('pipeline.historyHeading')} minW="680px" css={zebraTable} bg="transparent">
        <Table.Caption srOnly>{t('pipeline.runsCaption')}</Table.Caption>
        <Table.Header>
          <Table.Row bg="transparent">
            <Table.ColumnHeader {...zebraHead}>{t('pipeline.colRunId')}</Table.ColumnHeader>
            <Table.ColumnHeader {...zebraHead}>{t('pipeline.colLastTask')}</Table.ColumnHeader>
            <Table.ColumnHeader {...zebraHead}>{t('pipeline.colStatus')}</Table.ColumnHeader>
            <Table.ColumnHeader {...zebraHead}>{t('pipeline.colStarted')}</Table.ColumnHeader>
            <Table.ColumnHeader {...zebraHead}>{t('pipeline.colFinished')}</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {runs.map((r, i) => (
            <Table.Row key={r.runId} bg="transparent" _hover={{ '& > td': { bg: 'accent.subtle' } }}>
              <Table.Cell {...zebraCell(i, 0, 4)} wordBreak="break-word" fontWeight="medium" color="fg.default">{r.runId}</Table.Cell>
              <Table.Cell {...zebraCell(i, 1, 4)}>
                <Box as="span" px="2" py="0.5" borderRadius="8px" bg="tint.accent" color="chipFg.accent" fontSize="13px">{r.lastTask}</Box>
              </Table.Cell>
              <Table.Cell {...zebraCell(i, 2, 4)}>
                <StatusBadge status={r.status} />
                {r.status === 'FAILED' && r.failedTasks.length > 0 && <div>{t('pipeline.failedTasks', { tasks: r.failedTasks.join(', ') })}</div>}
                {r.running && r.status !== 'RUNNING' && <div>{t('pipeline.running')}</div>}
                {r.incomplete && <div>{t('pipeline.maybeIncomplete')}</div>}
              </Table.Cell>
              <Table.Cell {...zebraCell(i, 3, 4)} color="fg.muted" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatTime(r.startedAt)}</Table.Cell>
              <Table.Cell {...zebraCell(i, 4, 4)} fontWeight="semibold" color="fg.default" style={{ fontVariantNumeric: 'tabular-nums' }}>{r.running ? t('pipeline.running') : formatTime(r.finishedAt)}</Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Box>
  )
}
