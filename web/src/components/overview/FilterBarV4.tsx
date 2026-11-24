import { Box, Button, chakra, Flex, Switch, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { colorVar } from '../../lib/tokenVar'
import { RFM_SEGMENTS } from '../../lib/rfm'
import { GRAIN_LABEL, GRAINS } from '../../lib/url'
import { useFiltersStore } from '../../state/filters'
import { DateRangePicker } from '../DateRangePicker'
import { CountryMenu } from './CountryMenu'

interface Props {
  min: string
  max: string
  countryOptions: readonly string[]
  activeSegments: ReadonlySet<string>
  onToggleSegment: (name: string) => void
  onResetSegments: () => void
}

export function FilterBarV4({ min, max, countryOptions, activeSegments, onToggleSegment, onResetSegments }: Props) {
  const { from, to, grain, countries, compareLastYear, set, reset } = useFiltersStore(
    useShallow((s) => ({ from: s.from, to: s.to, grain: s.grain, countries: s.countries, compareLastYear: s.compareLastYear, set: s.set, reset: s.reset })),
  )
  const [resetCount, setResetCount] = useState(0)
  const helper = 'Perbandingan tahun lalu memakai geseran 364 hari (kalender retail)'

  return (
    <Flex data-testid="filter-bar" fontSize="13px" columnGap="3" rowGap="2.5" wrap="wrap" align="center">
      <Flex role="group" aria-label="Granularitas" gap="0.5" p="1" bg="bg.panel" boxShadow="soft" borderRadius="chip">
        {GRAINS.map((g) => (
          <Button key={g} size="xs" h="8" px="4" fontSize="13px" fontWeight="normal" borderRadius="chip" variant="ghost" aria-pressed={g === grain} bg={g === grain ? 'accent.subtle' : 'transparent'} color={g === grain ? 'accent.fg' : 'fg.muted'} onClick={() => set({ grain: g })}>
            {GRAIN_LABEL[g]}
          </Button>
        ))}
      </Flex>
      <DateRangePicker key={resetCount} value={{ from, to }} onChange={(r) => set({ from: r.from, to: r.to })} min={min} max={max} />
      <CountryMenu options={countryOptions} selected={countries} onChange={(next) => set({ countries: next })} />
          <Flex gap="1.5" wrap="wrap" align="center" role="group" aria-label="Segmen RFM">
            <Text as="span" fontSize="12px" color="fg.muted">RFM</Text>
            {RFM_SEGMENTS.map((s) => {
              const on = activeSegments.has(s.name)
              return (
                <chakra.button type="button" key={s.name} display="flex" alignItems="center" aria-pressed={on} onClick={() => onToggleSegment(s.name)} gap="1.5" px="3" py="1.5" borderRadius="pill" fontSize="12px" boxShadow="soft" bg={on ? 'bg.panel' : 'bg.subtle'} opacity={on ? 1 : 0.55} cursor="pointer">
                  <Box as="span" w="2.5" h="2.5" borderRadius="full" style={{ background: colorVar(s.token) }} />
                  {s.label}
                </chakra.button>
              )
            })}
          </Flex>
      <Flex ml="auto" align="center" gap="4" wrap="wrap">
        <Box title={helper}>
          <Switch.Root size="sm" colorPalette="accent" checked={compareLastYear} onCheckedChange={(e) => set({ compareLastYear: e.checked })}>
            <Switch.HiddenInput aria-description={helper} />
            <Switch.Control />
            <Switch.Label>Bandingkan tahun lalu</Switch.Label>
          </Switch.Root>
        </Box>
        <Button size="xs" fontSize="13px" variant="ghost" color="accent.solid" onClick={() => { reset(); onResetSegments(); setResetCount((n) => n + 1) }}>
          Atur ulang
        </Button>
      </Flex>
    </Flex>
  )
}
