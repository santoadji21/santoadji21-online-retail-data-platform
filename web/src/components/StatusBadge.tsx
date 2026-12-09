import { Badge } from '@chakra-ui/react'
import { useT } from '../i18n'
import { statusStyle } from '../lib/pipeline'

/** Status selalu berupa warna DAN teks; status tak dikenal tampil apa adanya, warna netral. */
export function StatusBadge({ status }: { status: string }) {
  const t = useT()
  const s = statusStyle(status)
  return (
    <Badge colorPalette={s.palette} variant="subtle">
      {s.label}
      {status === 'RUNNING' ? ` (${t('common.running')})` : ''}
    </Badge>
  )
}
