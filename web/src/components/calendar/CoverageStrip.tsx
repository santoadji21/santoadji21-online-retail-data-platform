import { Box, Flex, Text } from '@chakra-ui/react'
import { useLocale, useT } from '../../i18n'
import { calendarMonthOf, fmtShort, monthName } from '../datepicker/format'
import type { PeriodView, WeekCoverage } from './calendarData'

const NRF_START_MONTH = 2
const CELL: Record<WeekCoverage, string> = { full: 'accent.solid', partial: 'orange.400', none: 'gray.muted' }

function Key({ color, label }: { color: string; label: string }) {
  return (
    <Flex as="span" align="center" gap="1.5" whiteSpace="nowrap">
      <Box as="i" w="2.5" h="2.5" borderRadius="3px" bg={color} />{label}
    </Flex>
  )
}

/** Garis cakupan data per minggu (satu blok per minggu, lebar kelompok sebanding jumlah minggu). Dekoratif: rincian ada di kartu periode. */
export function CoverageStrip({ periods, note }: { periods: PeriodView[]; note: string }) {
  const t = useT()
  const lang = useLocale()
  const label = (c: WeekCoverage) => t(c === 'none' ? 'calendar.noData' : c === 'partial' ? 'calendar.partial' : 'calendar.hasData')
  return (
    <Flex as="section" aria-labelledby="cal-cover" direction="column" gap="3.5" bg="bg.panel" borderRadius="card" boxShadow="card" px={{ base: '5', md: "6" }} py="5">
      <Flex justify="space-between" align="center" wrap="wrap" gap="2.5 4">
        <Text as="h2" id="cal-cover" fontSize="16px" fontWeight="semibold" color="fg.default">{t('calendar.coverageHeading')}</Text>
        <Flex gap="4" fontSize="12px" color="fg.muted" wrap="wrap">
          <Key color={CELL.full} label={t('calendar.hasData')} />
          <Key color={CELL.partial} label={t('calendar.partial')} />
          <Key color={CELL.none} label={t('calendar.noData')} />
        </Flex>
      </Flex>
      <Flex gap="1.5" aria-hidden="true" data-testid="coverage-strip">
        {periods.map(({ month, weeks }) => (
          <Flex key={month.index} direction="column" gap="1.5" flex={month.weeks} minW="0">
            <Flex gap="0.5" h="26px">
              {weeks.map((w) => (
                <Box key={w.week} flex="1" borderRadius="4px" bg={CELL[w.coverage]} title={`${t('calendar.weekN', { n: w.week })} · ${fmtShort(lang, w.start)} – ${fmtShort(lang, w.end)} · ${label(w.coverage)}`} />
              ))}
            </Flex>
            <Text as="span" fontSize="11px" color="fg.muted" textAlign="center" whiteSpace="nowrap" overflow="hidden">{monthName(lang, calendarMonthOf(month.index, NRF_START_MONTH)).slice(0, 3)}</Text>
          </Flex>
        ))}
      </Flex>
      <Text data-testid="bounds-note" fontSize="13px" color="fg.muted" lineHeight="1.5">{note}</Text>
    </Flex>
  )
}
