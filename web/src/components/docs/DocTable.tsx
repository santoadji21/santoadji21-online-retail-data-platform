import { Box, Table } from '@chakra-ui/react'

export type ChipTone = 'key' | 'string' | 'literal'

/** Kode inline dalam chip kecil berlatar tint; hanya nilai berbentuk kode yang memakainya, teks lain tetap polos. */
export function Chip({ tone = 'key', children }: { tone?: ChipTone; children: React.ReactNode }) {
  return (
    <Box as="span" display="inline-block" px="2" py="0.5" borderRadius="8px" bg={`tint.${tone}`} color={`chipFg.${tone}`} fontFamily="mono" fontSize="13px" lineHeight="1.5" overflowWrap="anywhere">
      {children}
    </Box>
  )
}

export interface DocRow { key: string; cells: React.ReactNode[] }

/**
 * Tabel gaya dokumentasi: tanpa bingkai dan tanpa latar kepala; kepala tebal dengan satu garis di bawahnya,
 * baris dipisah garis tipis, sel rata kiri dengan konten. Bergulir horizontal di layar sempit.
 * Hierarki huruf: tabel penjelasan menebalkan kolom istilah (kolom 0); tabel "label ke nilai" (`valueCol`) menebalkan NILAI
 * karena itu yang dipindai pembaca, dan merendahkan label (reguler, redup). Angka memakai lebar tabular supaya rapi bila bertumpuk.
 */
export function DocTable({ label, head, rows, valueCol }: { label: string; head: string[]; rows: DocRow[]; valueCol?: number }) {
  const cell = { px: '0', pr: '6', py: '3.5', borderBottomWidth: '1px', borderColor: 'border.subtle', verticalAlign: 'top', fontSize: '15px', lineHeight: '1.55' } as const
  return (
    <Box overflowX="auto" mt="3">
      <Table.Root size="md" aria-label={label} minW="480px">
        <Table.Header>
          <Table.Row bg="transparent">
            {head.map((h) => (
              <Table.ColumnHeader key={h} {...cell} py="3" color="fg.default" fontWeight="semibold" whiteSpace="nowrap">{h}</Table.ColumnHeader>
            ))}
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((r) => (
            <Table.Row key={r.key} bg="transparent">
              {r.cells.map((c, i) => (
                <Table.Cell
                  key={i}
                  {...cell}
                  color={valueCol === undefined ? (i === 0 ? 'fg.default' : 'fg.muted') : i === valueCol ? 'fg.default' : 'fg.muted'}
                  fontWeight={valueCol === undefined ? (i === 0 ? 'medium' : undefined) : i === valueCol ? 'semibold' : undefined}
                  fontVariantNumeric={i === valueCol ? 'tabular-nums' : undefined}
                >
                  {c}
                </Table.Cell>
              ))}
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Box>
  )
}
