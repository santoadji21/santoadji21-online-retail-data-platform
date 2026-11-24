import { Table } from '@chakra-ui/react'
import { useT } from '../i18n'
import { formatTime, type RunGroup } from '../lib/pipeline'
import { StatusBadge } from './StatusBadge'

/** Satu baris per run_id: status turunan dari baris terbaru per task. */
export function RunsTable({ runs }: { runs: RunGroup[] }) {
  const t = useT()
  return (
    <Table.Root size="sm" aria-label={t('pipeline.historyHeading')}>
      <Table.Caption srOnly>{t('pipeline.runsCaption')}</Table.Caption>
      <Table.Header>
        <Table.Row>
          <Table.ColumnHeader>{t('pipeline.colRunId')}</Table.ColumnHeader>
          <Table.ColumnHeader>{t('pipeline.colLastTask')}</Table.ColumnHeader>
          <Table.ColumnHeader>{t('pipeline.colStatus')}</Table.ColumnHeader>
          <Table.ColumnHeader>{t('pipeline.colStarted')}</Table.ColumnHeader>
          <Table.ColumnHeader>{t('pipeline.colFinished')}</Table.ColumnHeader>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {runs.map((r) => (
          <Table.Row key={r.runId}>
            <Table.Cell wordBreak="break-word">{r.runId}</Table.Cell>
            <Table.Cell>{r.lastTask}</Table.Cell>
            <Table.Cell><StatusBadge status={r.status} />
              {r.status === 'FAILED' && r.failedTasks.length > 0 && <div>{t('pipeline.failedTasks', { tasks: r.failedTasks.join(', ') })}</div>}
              {r.running && r.status !== 'RUNNING' && <div>{t('pipeline.running')}</div>}
              {r.incomplete && <div>{t('pipeline.maybeIncomplete')}</div>}
            </Table.Cell>
            <Table.Cell>{formatTime(r.startedAt)}</Table.Cell>
            <Table.Cell>{r.running ? t('pipeline.running') : formatTime(r.finishedAt)}</Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table.Root>
  )
}
