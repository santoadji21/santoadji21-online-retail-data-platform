import { Box, Table } from '@chakra-ui/react'
import { IconCheck, IconMinus, IconX } from '@tabler/icons-react'
import { useT } from '../i18n'
import { formatDecimal } from '../lib/format'
import { checkGroup } from '../lib/pipeline'
import { zebraCell, zebraHead, zebraTable } from './pipeline/rowStyle'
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

const NUM = { fontVariantNumeric: 'tabular-nums' } as const

/** Penanda hasil di ujung baris: lingkaran hijau bercentang (PASS), merah bersilang (FAIL), abu bergaris (lainnya). */
function Mark({ status }: { status: string }) {
  const pass = status === 'PASS'
  const fail = status === 'FAIL'
  const Icon = pass ? IconCheck : fail ? IconX : IconMinus
  return (
    <Box as="span" aria-hidden="true" w="5" h="5" borderRadius="full" display="inline-grid" placeItems="center" bg={pass ? 'delta.up.fg' : fail ? 'delta.down.fg' : 'fg.muted'} color="bg.panel">
      <Icon size={12} stroke={3.5} />
    </Box>
  )
}

export function DqTable({ rows }: { rows: DqRow[] }) {
  const t = useT()
  const na = t('pipeline.na')
  return (
    <Box overflowX="auto">
      <Table.Root size="sm" aria-label={t('pipeline.dqTableLabel')} minW="600px" css={zebraTable} bg="transparent">
        <Table.Header>
          <Table.Row bg="transparent">
            <Table.ColumnHeader {...zebraHead}>{t('pipeline.colCheck')}</Table.ColumnHeader>
            <Table.ColumnHeader {...zebraHead}>{t('pipeline.colStatus')}</Table.ColumnHeader>
            <Table.ColumnHeader {...zebraHead} textAlign="end">{t('pipeline.colExpected')}</Table.ColumnHeader>
            <Table.ColumnHeader {...zebraHead} textAlign="end">{t('pipeline.colActual')}</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((r, i) => (
            <Table.Row key={`${r.checkName}-${i}`} bg="transparent" _hover={{ '& > td': { bg: 'accent.subtle' } }}>
              <Table.Cell {...zebraCell(i, 0, 3)} wordBreak="break-word">
                <Box as="span" display="inline-flex" alignItems="center" gap="2.5">
                  <Box as="b" aria-hidden="true" minW="11" textAlign="center" px="1.5" py="0.5" borderRadius="6px" bg="tint.accent" color="chipFg.accent" fontSize="11px" fontWeight="semibold">{checkGroup(r.checkName)}</Box>
                  <span>{r.checkName}</span>
                </Box>
              </Table.Cell>
              <Table.Cell {...zebraCell(i, 1, 3)}><StatusBadge status={r.status} /></Table.Cell>
              <Table.Cell {...zebraCell(i, 2, 3)} textAlign="end" color="fg.muted" style={NUM}>{val(r.expected, rowDecimals(r), na)}</Table.Cell>
              <Table.Cell {...zebraCell(i, 3, 3)} fontWeight="semibold" color="fg.default" style={NUM}>
                <Box as="span" display="flex" alignItems="center" justifyContent="flex-end" gap="3">
                  <span>{val(r.actual, rowDecimals(r), na)}</span>
                  <Mark status={r.status} />
                </Box>
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Box>
  )
}
