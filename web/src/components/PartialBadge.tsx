import { Badge } from '@chakra-ui/react'
import { useT } from '../i18n'

export function PartialBadge() {
  const t = useT()
  return (
    <Badge colorPalette="orange" variant="subtle">
      {t('common.partial')}
    </Badge>
  )
}
