import { Box, Flex, Heading, Text } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { QueryState } from '../QueryState'
import { InfoTip } from './InfoTip'
import { useT } from '../../i18n'

export type CardGlyph = 'basket' | 'forecast' | 'bridge' | 'flow' | 'globe' | 'cluster' | 'table' | 'spark'

interface Props {
  testId: string
  title: string
  sub?: string
  /** Ikon lencana di kiri judul. */
  glyph?: CardGlyph
  /** Penjelasan panjang di balik ikon info di samping judul (selalu ada di DOM). */
  info?: ReactNode
  /** Kontrol kartu (dropdown dsb.) di pita berlatar di bawah judul. */
  toolbar?: ReactNode
  isLoading: boolean
  error: unknown
  onRetry: () => void
  /** true bila API mengembalikan null / tidak ada data: tampil pesan "data belum cukup". */
  isNull: boolean
  children: ReactNode
}

function Glyph({ kind }: { kind: CardGlyph }) {
  const common = { width: 20, height: 20, viewBox: '0 0 20 20', fill: 'none', 'aria-hidden': true } as const
  const stroke = { stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
  switch (kind) {
    case 'basket':
      return (
        <svg {...common}><path d="M3 7.5h14l-1.4 7.2a1.5 1.5 0 0 1-1.47 1.2H5.87a1.5 1.5 0 0 1-1.47-1.2L3 7.5Z" {...stroke} /><path d="m7 7.5 2-4M13 7.5l-2-4" {...stroke} /></svg>
      )
    case 'forecast':
      return (
        <svg {...common}><path d="M3 15.5 7.5 10l3 2.5L16.5 5" {...stroke} /><path d="M13 5h3.5v3.5" {...stroke} /></svg>
      )
    case 'bridge':
      return (
        <svg {...common}><path d="M3 15.5V9m4 6.5V6m4 9.5V11m4 4.5V4" {...stroke} /></svg>
      )
    case 'globe':
      return (
        <svg {...common}><circle cx="10" cy="10" r="7" {...stroke} /><path d="M3 10h14M10 3c2.2 2 3.2 4.4 3.2 7S12.2 15 10 17M10 3C7.8 5 6.8 7.4 6.8 10S7.8 15 10 17" {...stroke} /></svg>
      )
    case 'cluster':
      return (
        <svg {...common}><circle cx="6" cy="6.5" r="2" {...stroke} /><circle cx="14" cy="6" r="2" {...stroke} /><circle cx="10" cy="14" r="2" {...stroke} /><path d="M7.7 7.6 9 12M12.4 7.4 11 12" {...stroke} /></svg>
      )
    case 'table':
      return (
        <svg {...common}><rect x="3" y="4" width="14" height="12" rx="2" {...stroke} /><path d="M3 8.5h14M8 8.5V16" {...stroke} /></svg>
      )
    case 'spark':
      return (
        <svg {...common}><path d="M10 3v3M10 14v3M3 10h3M14 10h3M5.2 5.2l2 2M12.8 12.8l2 2M14.8 5.2l-2 2M7.2 12.8l-2 2" {...stroke} /></svg>
      )
    case 'flow':
      return (
        <svg {...common}><path d="M4 6h8m0 0-2.5-2.5M12 6l-2.5 2.5M16 14H8m0 0 2.5 2.5M8 14l2.5-2.5" {...stroke} /></svg>
      )
  }
}

/** Kartu Analytics: lencana ikon + judul + info, pita kontrol berlatar, lalu status memuat/galat/kosong yang seragam. */
export function AnalyticsCard({ testId, title, sub, glyph, info, toolbar, isLoading, error, onRetry, isNull, children }: Props) {
  const t = useT()
  return (
    <Flex as="section" id={testId} style={{ scrollMarginTop: 'calc(var(--header-h, 64px) + 120px)' }} data-testid={testId} aria-label={title} direction="column" gap="4" p={{ base: '4', md: '5' }} bg="bg.panel" borderRadius="card" boxShadow="card" minW="0">
      <Flex align="flex-start" gap="3">
        {glyph && (
          <Flex aria-hidden="true" flexShrink={0} align="center" justify="center" w="10" h="10" borderRadius="chip" bg="accent.subtle" color="accent.fg">
            <Glyph kind={glyph} />
          </Flex>
        )}
        <Box minW="0" flex="1">
          <Flex align="center" gap="1">
            <Heading as="h2" fontSize="lg" fontWeight="semibold" color="fg.default">{title}</Heading>
            {info && <InfoTip testId={`${testId}-info`}>{info}</InfoTip>}
          </Flex>
          {sub && <Text fontSize="13px" color="fg.muted" mt="0.5">{sub}</Text>}
        </Box>
      </Flex>
      {toolbar && (
        <Flex data-testid={`${testId}-toolbar`} gap="4" wrap="wrap" align="flex-end" p="3" bg="bg.subtle" borderRadius="chip">
          {toolbar}
        </Flex>
      )}
      <QueryState isLoading={isLoading} error={error} isEmpty={false} onRetry={onRetry}>
        {isNull ? <Text data-testid={`${testId}-empty`} color="fg.muted" py="6">{t('analytics.notEnough')}</Text> : children}
      </QueryState>
    </Flex>
  )
}
