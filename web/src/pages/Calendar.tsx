import { Box, Flex, Heading, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Segmented } from '../components/analytics/Segmented'
import { buildYearView, DATA_BOUNDS, PATTERN_OPTIONS, RETAIL_YEARS } from '../components/calendar/calendarData'
import { YearPeriods } from '../components/calendar/YearPeriods'
import { fmtFull } from '../components/datepicker/format'
import { useLocale, useT } from '../i18n'
import type { Pattern } from '../lib/retailCalendar'

export function Calendar() {
  const t = useT()
  const lang = useLocale()
  const [year, setYear] = useState<number>(2010)
  const [pattern, setPattern] = useState<Pattern>('4-5-4')
  const { fy, periods } = buildYearView(year, pattern)
  const stat = (label: string, value: string, id: string) => (
    <Flex direction="column" gap="0.5" key={id}>
      <Text as="dt" fontSize="13px" color="fg.muted">{label}</Text>
      <Text as="dd" data-testid={id} fontSize="xl" fontWeight="semibold" color="fg.default" style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</Text>
    </Flex>
  )
  return (
    <Flex direction="column" gap="8" minW="0">
      <Box>
        <Heading as="h1" fontSize="3xl" fontWeight="semibold" letterSpacing="-0.02em" color="fg.default">{t('calendar.title')}</Heading>
        <Text color="fg.muted" mt="1">{t('calendar.subtitle')}</Text>
      </Box>

      <Flex gap="4" wrap="wrap" align="center">
        <Segmented
          label={t('calendar.yearLabel')}
          value={String(year)}
          options={RETAIL_YEARS.map((y) => ({ value: String(y), label: t('calendar.yearOption', { year: y }) }))}
          onChange={(v) => setYear(Number(v))}
          testId="year-picker"
        />
        <Segmented
          label={t('calendar.patternLabel')}
          value={pattern}
          options={PATTERN_OPTIONS.map((p) => ({ value: p, label: p }))}
          onChange={setPattern}
          testId="pattern-picker"
        />
      </Flex>

      <Box as="section" aria-label={t('calendar.summaryLabel')}>
        <Flex as="dl" gap="10" wrap="wrap" m="0">
          {stat(t('calendar.summaryStart'), fmtFull(lang, fy.start), 'sum-start')}
          {stat(t('calendar.summaryEnd'), fmtFull(lang, fy.end), 'sum-end')}
          {stat(t('calendar.summaryWeeks'), t.n('calendar.weeksCount', fy.weeks), 'sum-weeks')}
          {stat(t('calendar.summaryPattern'), fy.pattern, 'sum-pattern')}
        </Flex>
        {fy.is53 && <Text fontSize="13px" color="fg.muted" mt="2">{t('calendar.is53')}</Text>}
        <Text data-testid="bounds-note" fontSize="13px" color="fg.muted" mt="3">
          {t('calendar.boundsNote', { from: fmtFull(lang, DATA_BOUNDS.from), to: fmtFull(lang, DATA_BOUNDS.to) })}
        </Text>
      </Box>

      <Box as="section" aria-labelledby="cal-periods">
        <Heading as="h2" id="cal-periods" fontSize="xl" fontWeight="semibold" color="fg.default" mb="4">{t('calendar.periodsHeading')}</Heading>
        <YearPeriods periods={periods} />
      </Box>

      <Box as="section" aria-labelledby="cal-explain" maxW="3xl">
        <Heading as="h2" id="cal-explain" fontSize="xl" fontWeight="semibold" color="fg.default" mb="2">{t('calendar.explainHeading')}</Heading>
        <Text color="fg.muted">{t('calendar.explainIntro')}</Text>
        <Text color="fg.default" mt="3">{t('calendar.explainFy')}</Text>
        <Text color="fg.default" mt="3">{t('calendar.explainTr')}</Text>
        <Text mt="3"><Link to="/docs/data" style={{ color: 'inherit', textDecoration: 'underline' }}>{t('calendar.explainLink')}</Link></Text>
      </Box>
    </Flex>
  )
}
