import { Box, Flex, Heading, Text } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { QueryState } from '../QueryState'
import { useT } from '../../i18n'

interface Props {
  testId: string
  title: string
  sub?: string
  isLoading: boolean
  error: unknown
  onRetry: () => void
  /** true bila API mengembalikan null / tidak ada data: tampil pesan "data belum cukup". */
  isNull: boolean
  children: ReactNode
}

/** Kartu Analytics: judul + subjudul, lalu status memuat/galat/kosong yang seragam. */
export function AnalyticsCard({ testId, title, sub, isLoading, error, onRetry, isNull, children }: Props) {
  const t = useT()
  return (
    <Flex as="section" data-testid={testId} aria-label={title} direction="column" gap="3" p="5" bg="bg.panel" borderRadius="card" boxShadow="card" minW="0">
      <Box>
        <Heading as="h2" fontSize="lg" fontWeight="semibold" color="fg.default">{title}</Heading>
        {sub && <Text fontSize="13px" color="fg.muted">{sub}</Text>}
      </Box>
      <QueryState isLoading={isLoading} error={error} isEmpty={false} onRetry={onRetry}>
        {isNull ? <Text data-testid={`${testId}-empty`} color="fg.muted" py="6">{t('analytics.notEnough')}</Text> : children}
      </QueryState>
    </Flex>
  )
}
