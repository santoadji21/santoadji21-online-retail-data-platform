import { Table } from '@chakra-ui/react'
import { useT } from '../i18n'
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

const val = (v: string | null | undefined, decimals: number, na: string) =>
  v == null || v === '' ? na : formatDecimal(v, { decimals })

export function DqTable({ rows }: { rows: DqRow[] }) {
  const t = useT()
  const na = t('pipeline.na')
  return (
    <Table.Root size="sm" aria-label={t('pipeline.dqTableLabel')}>
      <Table.Header>
        <Table.Row>
          <Table.ColumnHeader>{t('pipeline.colCheck')}</Table.ColumnHeader>
          <Table.ColumnHeader>{t('pipeline.colStatus')}</Table.ColumnHeader>
          <Table.ColumnHeader textAlign="end">{t('pipeline.colExpected')}</Table.ColumnHeader>
          <Table.ColumnHeader textAlign="end">{t('pipeline.colActual')}</Table.ColumnHeader>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {rows.map((r, i) => (
          <Table.Row key={`${r.checkName}-${i}`}>
            <Table.Cell wordBreak="break-word">{r.checkName}</Table.Cell>
            <Table.Cell><StatusBadge status={r.status} /></Table.Cell>
            <Table.Cell textAlign="end">{val(r.expected, rowDecimals(r), na)}</Table.Cell>
            <Table.Cell textAlign="end">{val(r.actual, rowDecimals(r), na)}</Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table.Root>
  )
}
