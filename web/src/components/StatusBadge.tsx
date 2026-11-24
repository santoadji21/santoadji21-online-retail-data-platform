import { Badge } from '@chakra-ui/react'
import { statusStyle } from '../lib/pipeline'

/** Status selalu berupa warna DAN teks; status tak dikenal tampil apa adanya, warna netral. */
export function StatusBadge({ status }: { status: string }) {
  const s = statusStyle(status)
  return (
    <Badge colorPalette={s.palette} variant="subtle">
      {s.label}
      {status === 'RUNNING' ? ' (sedang berjalan)' : ''}
    </Badge>
  )
}
