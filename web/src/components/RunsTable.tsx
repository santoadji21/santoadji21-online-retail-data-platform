import { Table } from '@chakra-ui/react'
import { formatTime, type RunGroup } from '../lib/pipeline'
import { StatusBadge } from './StatusBadge'

/** Satu baris per run_id: status turunan dari baris terbaru per task. */
export function RunsTable({ runs }: { runs: RunGroup[] }) {
  return (
    <Table.Root size="sm" aria-label="Riwayat run">
      <Table.Caption srOnly>Riwayat run pipeline, satu baris per run</Table.Caption>
      <Table.Header>
        <Table.Row>
          <Table.ColumnHeader>Run ID</Table.ColumnHeader>
          <Table.ColumnHeader>Task terakhir</Table.ColumnHeader>
          <Table.ColumnHeader>Status</Table.ColumnHeader>
          <Table.ColumnHeader>Mulai</Table.ColumnHeader>
          <Table.ColumnHeader>Selesai</Table.ColumnHeader>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {runs.map((r) => (
          <Table.Row key={r.runId}>
            <Table.Cell wordBreak="break-word">{r.runId}</Table.Cell>
            <Table.Cell>{r.lastTask}</Table.Cell>
            <Table.Cell><StatusBadge status={r.status} />
              {r.status === 'FAILED' && r.failedTasks.length > 0 && <div>gagal: {r.failedTasks.join(', ')}</div>}
              {r.running && r.status !== 'RUNNING' && <div>sedang berjalan</div>}
              {r.incomplete && <div>mungkin tidak lengkap</div>}
            </Table.Cell>
            <Table.Cell>{formatTime(r.startedAt)}</Table.Cell>
            <Table.Cell>{r.running ? 'sedang berjalan' : formatTime(r.finishedAt)}</Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table.Root>
  )
}
