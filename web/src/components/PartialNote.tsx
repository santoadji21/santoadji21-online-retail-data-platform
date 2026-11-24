import { Box, Flex, Text } from '@chakra-ui/react'
import { useT } from '../i18n'

const MAX_LISTED = 6

/** Ikon info SVG inline (tanpa pustaka ikon); mengikuti warna teks. */
function InfoIcon() {
  return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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
  return (
    <Flex data-testid="partial-note" role="note" gap="3" align="flex-start" bg="accent.subtle" color="fg.default" borderRadius="chip" p="3.5" fontSize="sm">
      <Flex aria-hidden flexShrink={0} w="7" h="7" align="center" justify="center" borderRadius="full" bg="bg.panel" color="accent.fg">
        <InfoIcon />
      </Flex>
      <Box minW="0">
        <Text fontWeight="semibold">{t('overview.partialTitle')}</Text>
        <Text mt="1">{t('overview.partialNote', { from, to })}</Text>
        <Text mt="1" data-testid="partial-list">
          {partialPeriods.length === 0
            ? t('overview.partialNone')
            : t('overview.partialList', { list: shown.join(', ') + (rest > 0 ? t('overview.partialMore', { count: rest }) : '') })}
        </Text>
        {compareLastYear && <Text mt="1">{t('overview.partialYoy')}</Text>}
      </Box>
    </Flex>
  )
}
