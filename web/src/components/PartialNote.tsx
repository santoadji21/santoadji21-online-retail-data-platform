import { Box, Flex, Text } from '@chakra-ui/react'
import { useT } from '../i18n'

const MAX_LISTED = 6

/** Ikon info SVG inline (tanpa pustaka ikon); mengikuti warna teks. */
function InfoIcon() {
  return (
    <svg aria-hidden width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 11v5.5" />
      <path d="M12 7.6v.01" />
    </svg>
  )
}

/**
 * Catatan periode parsial pada kartu tren: apa itu periode parsial, rentang data, daftar periode parsial
 * pada tampilan ini (dari data API, bukan karangan), dan catatan pembanding tahun lalu.
 */
export function PartialNote({ from, to, partialPeriods, compareLastYear }: { from: string; to: string; partialPeriods: readonly string[]; compareLastYear: boolean }) {
  const t = useT()
  const shown = partialPeriods.slice(0, MAX_LISTED)
  const rest = partialPeriods.length - shown.length
  const list =
    partialPeriods.length === 0
      ? t('overview.partialNone')
      : t('overview.partialList', { list: shown.join(', ') + (rest > 0 ? t('overview.partialMore', { count: rest }) : '') })
  return (
    <Flex data-testid="partial-note" role="note" gap="2.5" align="flex-start" bg="accent.subtle" color="fg.default" borderRadius="chip" px="3" py="2" fontSize="13px" lineHeight="1.45">
      <Box aria-hidden flexShrink={0} mt="0.5" color="accent.fg">
        <InfoIcon />
      </Box>
      <Text minW="0">
        <Text as="span" fontWeight="semibold">{t('overview.partialTitle')}</Text> {t('overview.partialNote', { from, to })}{' '}
        <span data-testid="partial-list">{list}</span>
        {compareLastYear && <> {t('overview.partialYoy')}</>}
      </Text>
    </Flex>
  )
}
