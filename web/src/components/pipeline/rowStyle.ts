/**
 * Gaya baris tabel "zebra bersudut bulat" yang dipakai tabel Pipeline & DQ. Tabel HTML asli dipertahankan (semantik dan
 * pembaca layar): jarak antar baris lewat border-spacing, latar dan sudut dipasang per sel.
 */
export const zebraTable = { borderCollapse: 'separate', borderSpacing: '0 6px' } as const

export function zebraCell(rowIndex: number, colIndex: number, lastCol: number) {
  return {
    bg: rowIndex % 2 === 0 ? 'bg.subtle' : 'bg.panel',
    borderBottomWidth: '0',
    px: '4',
    py: '3',
    fontSize: '14px',
    borderLeftRadius: colIndex === 0 ? '14px' : undefined,
    borderRightRadius: colIndex === lastCol ? '14px' : undefined,
  } as const
}

export const zebraHead = { px: '4', pb: '1', pt: '0', color: 'fg.muted', fontWeight: 'normal', fontSize: '12px', borderBottomWidth: '0', bg: 'transparent' } as const
