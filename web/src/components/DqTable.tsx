import { Table } from '@chakra-ui/react'
import { formatDecimal } from '../lib/format'
import { StatusBadge } from './StatusBadge'

export interface DqRow {
  runId: string
  checkName: string
  status: string
  expected?: string | null
  actual?: string | null
}

const val = (v?: string | null) => (v == null || v === '' ? 'tidak tersedia' : formatDecimal(v, { decimals: v.includes('.') ? 2 : 0 }))

export function DqTable({ rows }: { rows: DqRow[] }) {
  return (
    <Table.Root size="sm" aria-label="Hasil kualitas data">
      <Table.Header>
        <Table.Row>
          <Table.ColumnHeader>Pengecekan</Table.ColumnHeader>
          <Table.ColumnHeader>Status</Table.ColumnHeader>
          <Table.ColumnHeader textAlign="end">Diharapkan</Table.ColumnHeader>
          <Table.ColumnHeader textAlign="end">Aktual</Table.ColumnHeader>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {rows.map((r, i) => (
          <Table.Row key={`${r.checkName}-${i}`}>
            <Table.Cell wordBreak="break-word">{r.checkName}</Table.Cell>
            <Table.Cell><StatusBadge status={r.status} /></Table.Cell>
            <Table.Cell textAlign="end">{val(r.expected)}</Table.Cell>
            <Table.Cell textAlign="end">{val(r.actual)}</Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table.Root>
  )
}
