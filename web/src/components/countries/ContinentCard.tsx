import { Box, Flex, Text } from '@chakra-ui/react'
import { useMemo, useState } from 'react'
import { useLocale, useT } from '../../i18n'
import { continentKey } from './continent'
import { continentSummary, type CountryRow } from '../../lib/countryInsights'
import { formatCompactDecimal, formatDecimal } from '../../lib/format'
import { AnalyticsCard } from '../analytics/AnalyticsCard'
import { Segmented } from '../analytics/Segmented'

export function ContinentCard({ rows }: { rows: readonly CountryRow[] }) {
  const t = useT()
  const lang = useLocale()
  const [mode, setMode] = useState<'all' | 'noUk'>('all')
  const data = useMemo(() => continentSummary(rows, { excludeUk: mode === 'noUk' }), [rows, mode])
  const maxShare = Math.max(1, ...data.map((d) => d.sharePct))
  return (
    <AnalyticsCard testId="countries-continents" title={t('countries.ct.title')} sub={t('countries.ct.sub')} glyph="globe" isLoading={false} error={null} onRetry={() => undefined} isNull={data.length === 0}>
      <Flex justify="space-between" align="center" gap="3" wrap="wrap">
        <Text fontSize="xs" color="fg.muted" maxW="62ch">{t('countries.ct.note')}</Text>
        <Segmented track="subtle"
          testId="continent-mode"
          label={t('countries.ct.view')}
          value={mode}
          onChange={setMode}
          options={[{ value: 'all', label: t('countries.ct.withUk') }, { value: 'noUk', label: t('countries.ct.excludeUk') }]}
        />
      </Flex>
      <Flex as="ul" role="list" direction="column" gap="2" listStyleType="none" p="0" m="0">
        {data.map((d) => (
          <Flex as="li" key={d.continent} data-continent={d.continent} align="center" gap="4" wrap="wrap" py="1">
            <Box w={{ base: '100%', md: '160px' }} flexShrink={0}>
              <Text fontWeight="medium" color="fg.default">{t(continentKey(d.continent))}</Text>
              <Text fontSize="xs" color="fg.muted">{t.n('countries.ct.row', d.countries, { aov: d.aov === null ? '–' : formatDecimal(d.aov.toFixed(2), { prefix: '£', lang }) })}</Text>
            </Box>
            <Box flex="1 1 160px" minW="0" h="3" bg="bg.subtle" borderRadius="full" overflow="hidden" aria-hidden="true">
              <Box h="100%" borderRadius="full" bg="accent.solid" style={{ width: `${Math.max(1.5, (d.sharePct / maxShare) * 100)}%` }} />
            </Box>
            <Flex direction="column" align="flex-end" minW="104px" style={{ fontVariantNumeric: 'tabular-nums' }}>
              <Text fontWeight="semibold" color="fg.default">{formatCompactDecimal(d.revenue.toFixed(2), { prefix: '£', lang })}</Text>
              <Text fontSize="xs" color="fg.muted">{formatDecimal(d.sharePct.toFixed(1), { decimals: 1, lang })}%</Text>
            </Flex>
          </Flex>
        ))}
      </Flex>
    </AnalyticsCard>
  )
}
