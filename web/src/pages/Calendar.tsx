import { Box, Flex, Grid, Heading, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { buildYearView, DATA_BOUNDS, PATTERN_OPTIONS, RETAIL_YEARS } from '../components/calendar/calendarData'
import { CoverageStrip } from '../components/calendar/CoverageStrip'
import { Segmented } from '../components/analytics/Segmented'
import { YearPeriods } from '../components/calendar/YearPeriods'
import { fmtFull } from '../components/datepicker/format'
import { useLocale, useT } from '../i18n'
import { Fragment } from 'react'
import type { Pattern } from '../lib/retailCalendar'

export function Calendar() {
  const t = useT()
  const lang = useLocale()
  const [year, setYear] = useState<number>(2010)
  const [pattern, setPattern] = useState<Pattern>('4-5-4')
  const { fy, periods } = buildYearView(year, pattern)
  const dataWeeks = periods.reduce((n, p) => n + p.weeks.filter((w) => w.coverage !== 'none').length, 0)
  const stat = (label: string, value: string, id: string, solid = false) => (
    <Flex direction="column" gap="0.5" key={id} bg={solid ? 'accent.solid' : 'bg.panel'} color={solid ? 'accent.contrast' : 'fg.default'} borderRadius="20px" px="5" py="4" boxShadow="soft">
      <Text as="dt" fontSize="12px" color={solid ? 'accent.contrast' : 'fg.muted'} opacity={solid ? 0.8 : 1}>{label}</Text>
      <Text as="dd" data-testid={id} fontSize="22px" fontWeight="semibold" letterSpacing="-0.01em" whiteSpace="nowrap" style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</Text>
    </Flex>
  )
  const note = t('calendar.boundsNote', { from: fmtFull(lang, DATA_BOUNDS.from), to: fmtFull(lang, DATA_BOUNDS.to) })
  const explain = (tag: string, solid: boolean, title: string, body: string) => (
    <Flex direction="column" gap="2.5" bg="bg.panel" borderRadius="22px" boxShadow="card" px="6" py="5">
      <Flex align="center" gap="2.5">
        <Text as="b" fontSize="13px" fontWeight="semibold" px="2.5" py="1" borderRadius="10px" bg={solid ? 'accent.solid' : 'blue.subtle'} color={solid ? 'accent.contrast' : 'blue.fg'}>{tag}</Text>
        <Text as="span" fontSize="16px" fontWeight="semibold" color="fg.default">{title}</Text>
      </Flex>
      <Text fontSize="14px" lineHeight="1.55" color="fg.default">
        {body.split('`').map((part, i) => (i % 2 ? <Text as="code" key={i} bg="gray.subtle" color="fg.default" borderRadius="6px" px="1.5" fontSize="13px">{part}</Text> : <Fragment key={i}>{part}</Fragment>))}
      </Text>
    </Flex>
  )
  return (
    <Flex direction="column" gap="5" minW="0">
      <Flex justify="space-between" align="flex-end" wrap="wrap" gap="3.5">
        <Box>
          <Heading as="h1" fontSize="3xl" fontWeight="semibold" letterSpacing="-0.02em" color="fg.default">{t('calendar.title')}</Heading>
          <Text color="fg.muted" mt="1">{t('calendar.subtitle')}</Text>
        </Box>
        <Flex gap="2.5" wrap="wrap">
          <Segmented
            tone="soft"
            label={t('calendar.yearLabel')}
            value={String(year)}
            options={RETAIL_YEARS.map((y) => ({ value: String(y), label: t('calendar.yearOption', { year: y }) }))}
            onChange={(v) => setYear(Number(v))}
            testId="year-picker"
          />
          <Segmented tone="solid" label={t('calendar.patternLabel')} value={pattern} options={PATTERN_OPTIONS.map((p) => ({ value: p, label: p }))} onChange={setPattern} testId="pattern-picker" />
        </Flex>
      </Flex>

      <Box as="section" aria-label={t('calendar.summaryLabel')}>
        <Grid as="dl" gap="3" m="0" templateColumns="repeat(auto-fit, minmax(150px, 1fr))">
          {stat(t('calendar.summaryStart'), fmtFull(lang, fy.start), 'sum-start')}
          {stat(t('calendar.summaryEnd'), fmtFull(lang, fy.end), 'sum-end')}
          {stat(t('calendar.summaryWeeks'), t.n('calendar.weeksCount', fy.weeks), 'sum-weeks')}
          {stat(t('calendar.summaryPattern'), fy.pattern, 'sum-pattern', true)}
          {stat(t('calendar.summaryDataWeeks'), t('calendar.dataWeeksOf', { n: dataWeeks, total: fy.weeks }), 'sum-data-weeks')}
        </Grid>
        {fy.is53 && <Text fontSize="13px" color="fg.muted" mt="2">{t('calendar.is53')}</Text>}
      </Box>

      <CoverageStrip periods={periods} note={note} />

      <Box as="section" aria-labelledby="cal-periods">
        <Heading as="h2" id="cal-periods" fontSize="18px" fontWeight="semibold" color="fg.default" mb="3">{t('calendar.periodsHeading')}</Heading>
        <YearPeriods periods={periods} />
      </Box>

      <Box as="section" aria-labelledby="cal-explain">
        <Heading as="h2" id="cal-explain" fontSize="18px" fontWeight="semibold" color="fg.default">{t('calendar.explainHeading')}</Heading>
        <Text fontSize="13px" color="fg.muted" mt="0.5" mb="3">{t('calendar.explainIntro')}</Text>
        <Grid gap="3.5" templateColumns="repeat(auto-fit, minmax(min(100%, 340px), 1fr))">
          {explain('FY', false, t('calendar.explainFyTitle'), t('calendar.explainFy'))}
          {explain('TR', true, t('calendar.explainTrTitle'), t('calendar.explainTr'))}
        </Grid>
        <Text mt="3.5" fontSize="14px"><Link to="/docs/data" style={{ color: 'var(--chakra-colors-accent-fg)' }}>{t('calendar.explainLink')}<span aria-hidden="true"> →</span></Link></Text>
      </Box>
    </Flex>
  )
}
