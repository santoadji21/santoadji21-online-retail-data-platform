import { Box, Flex, Grid, Text } from '@chakra-ui/react'
import { useLocale, useT } from '../../i18n'
import { calendarMonthOf, fmtFull, fmtShort, monthName } from '../datepicker/format'
import type { PeriodView, WeekCoverage } from './calendarData'

/** Bulan fiskal NRF mulai Februari (bawaan mesin); nama bulan mengikuti bahasa UI, bukan nama dari mesin. */
const NRF_START_MONTH = 2

function Badge({ coverage }: { coverage: Exclude<WeekCoverage, 'full'> }) {
  const t = useT()
  return (
    <Box as="span" data-testid={`badge-${coverage}`} px="2" py="0.5" borderRadius="8px" fontSize="12px" fontWeight="medium" whiteSpace="nowrap" bg={coverage === 'none' ? 'bg.subtle' : 'tint.literal'} color={coverage === 'none' ? 'fg.muted' : 'chipFg.literal'}>
      {t(coverage === 'none' ? 'calendar.noData' : 'calendar.partial')}
    </Box>
  )
}

/** Kisi 12 kartu periode retail: 3 kolom (>= 1100 px), 2 kolom (tablet), 1 kolom (ponsel). */
export function YearPeriods({ periods }: { periods: PeriodView[] }) {
  const t = useT()
  const lang = useLocale()
  return (
    <Grid gap="4" minW="0" templateColumns={{ base: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))', '2xl': 'repeat(3, minmax(0, 1fr))' }} css={{ '@media (min-width: 1100px)': { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' } }}>
      {periods.map(({ month, weeks }) => {
        const name = monthName(lang, calendarMonthOf(month.index, NRF_START_MONTH))
        return (
          <Box as="section" key={month.index} aria-labelledby={`period-${month.index}`} data-testid={`period-${month.index}`} minW="0" bg="bg.panel" borderWidth="1px" borderColor="border.subtle" borderRadius="chip" p="4">
            <Text as="h3" id={`period-${month.index}`} fontSize="md" fontWeight="semibold" color="fg.default">
              {t('calendar.periodTitle', { n: month.index + 1, name })}
            </Text>
            <Text fontSize="13px" color="fg.muted" mt="0.5">
              {t.n('calendar.weeksCount', month.weeks)}, Q{month.quarter}, {fmtShort(lang, month.start, true)} – {fmtShort(lang, month.end, true)}
            </Text>
            <Box as="ul" listStyleType="none" m="0" p="0" mt="3" aria-label={t('calendar.periodTableLabel', { n: month.index + 1 })}>
              {weeks.map((w) => (
                <Flex as="li" key={w.week} data-coverage={w.coverage} align="center" gap="3" py="1.5" borderTopWidth="1px" borderColor="border.subtle" fontSize="14px" minW="0">
                  <Text as="span" w="8" flexShrink={0} fontWeight="medium" color="fg.default" style={{ fontVariantNumeric: 'tabular-nums' }}>{w.week}</Text>
                  <Text as="span" flex="1" minW="0" color={w.coverage === 'none' ? 'fg.muted' : 'fg.default'}>
                    <time dateTime={w.start} aria-label={fmtFull(lang, w.start)}>{fmtShort(lang, w.start)}</time> – <time dateTime={w.end} aria-label={fmtFull(lang, w.end)}>{fmtShort(lang, w.end)}</time>
                  </Text>
                  {w.coverage !== 'full' && <Badge coverage={w.coverage} />}
                </Flex>
              ))}
            </Box>
          </Box>
        )
      })}
    </Grid>
  )
}
