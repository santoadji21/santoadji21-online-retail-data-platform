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

const MAX_DECIMALS = 6

/** Jumlah desimal bermakna dari string Decimal (nol di belakang dibuang; tanpa Number()). */
const fracLen = (v?: string | null) => {
  if (v == null) return 0
  const m = /\.(\d*?)0*$/.exec(v.trim())
  return m ? m[1].length : 0
}

/**
 * expected dan actual satu baris memakai jumlah desimal yang sama (desimal bermakna terbanyak,
 * maksimum 6), supaya selisih kecil (mis. di desimal ke-3) tetap terlihat dan kolomnya sejajar.
 */
const rowDecimals = (r: DqRow) => Math.min(MAX_DECIMALS, Math.max(fracLen(r.expected), fracLen(r.actual)))

const val = (v: string | null | undefined, decimals: number) =>
  v == null || v === '' ? 'tidak tersedia' : formatDecimal(v, { decimals })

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
            <Table.Cell textAlign="end">{val(r.expected, rowDecimals(r))}</Table.Cell>
            <Table.Cell textAlign="end">{val(r.actual, rowDecimals(r))}</Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table.Root>
  )
}
