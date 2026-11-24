import { Box, Button, Flex, Switch } from '@chakra-ui/react'
import { useShallow } from 'zustand/react/shallow'
import { GRAINS, type Grain } from '../../lib/url'
import { useT } from '../../i18n'
import { useFiltersStore } from '../../state/filters'
import { RetailDatePicker } from '../RetailDatePicker'
import { CountryMenu } from './CountryMenu'
import { RfmMenu } from './RfmMenu'

interface Props {
  min: string
  max: string
  countryOptions: readonly string[]
  activeSegments: ReadonlySet<string>
  onToggleSegment: (name: string) => void
  onResetSegments: () => void
}

const GRAIN_KEY = { DAY: 'filters.grainDay', WEEK_RETAIL: 'filters.grainWeek', MONTH: 'filters.grainMonth', QUARTER: 'filters.grainQuarter', YEAR: 'filters.grainYear' } as const satisfies Record<Grain, string>

export function FilterBarV4({ min, max, countryOptions, activeSegments, onToggleSegment, onResetSegments }: Props) {
  const { from, to, grain, countries, compareLastYear, set, reset } = useFiltersStore(
    useShallow((s) => ({ from: s.from, to: s.to, grain: s.grain, countries: s.countries, compareLastYear: s.compareLastYear, set: s.set, reset: s.reset })),
  )
  const t = useT()
  const helper = t('filters.compareHelper')
  const hasRange = from !== undefined || to !== undefined

  return (
    <Flex data-testid="filter-bar" fontSize="13px" columnGap="3" rowGap="2.5" wrap="wrap" align="center">
      <Flex role="group" aria-label={t('filters.grainGroup')} gap="0.5" p="1" flexWrap="wrap" maxW="full" bg="bg.panel" boxShadow="soft" borderRadius="chip">
        {GRAINS.map((g) => (
          <Button key={g} size="xs" h="8" px={{ base: 3, sm: 4 }} fontSize="13px" fontWeight="normal" borderRadius="chip" variant="ghost" aria-pressed={g === grain} bg={g === grain ? 'accent.subtle' : 'transparent'} color={g === grain ? 'accent.fg' : 'fg.muted'} onClick={() => set({ grain: g })}>
            {t(GRAIN_KEY[g])}
          </Button>
        ))}
      </Flex>
      <Flex gap="1.5" align="center" wrap="wrap">
        <RetailDatePicker
          value={{ from, to }}
          min={min}
          max={max}
          onApply={(r) => (r.from === min && r.to === max ? set({ from: undefined, to: undefined }) : set({ from: r.from, to: r.to }))}
        />
        {hasRange && (
          <Button size="xs" variant="ghost" color="accent.solid" fontSize="13px" onClick={() => set({ from: undefined, to: undefined })}>
            {t('filters.clearRange')}
          </Button>
        )}
      </Flex>
      <CountryMenu options={countryOptions} selected={countries} onChange={(next) => set({ countries: next })} />
      <RfmMenu active={activeSegments} onToggle={onToggleSegment} />
      <Flex align="center" columnGap="4" rowGap="2" wrap="wrap">
        <Box title={helper}>
          <Switch.Root size="sm" colorPalette="accent" checked={compareLastYear} onCheckedChange={(e) => set({ compareLastYear: e.checked })}>
            <Switch.HiddenInput aria-description={helper} />
            <Switch.Control />
            <Switch.Label>{t('filters.compareLastYear')}</Switch.Label>
          </Switch.Root>
        </Box>
        <Button size="xs" fontSize="13px" variant="ghost" color="accent.solid" onClick={() => { reset(); onResetSegments() }}>
          {t('filters.reset')}
        </Button>
      </Flex>
    </Flex>
  )
}
