import { Box, chakra, Flex, Grid } from '@chakra-ui/react'
import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useLocale, useT } from '../../i18n'
import {
  addDays,
  fiscalYearsOverlapping,
  getFiscalYear,
  getWeekRange,
  monthIndexFor,
  PATTERNS,
  type FiscalYear,
  type Pattern,
} from '../../lib/retailCalendar'
import { calendarMonthOf, fmtFull, fmtShort, monthName } from './format'
import { useNarrow } from './useNarrow'

export interface Range {
  from: string
  to: string
}

interface Props {
  initial: Range
  min: string
  max: string
  onApply: (r: Range) => void
  onCancel: () => void
}

const FISCAL_START_MONTH = 2 // sama dengan default mesin dan dim_retail_calendar
const DOW_KEYS = ['dow0', 'dow1', 'dow2', 'dow3', 'dow4', 'dow5', 'dow6'] as const
const focusRing = { outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' } as const
const hull = (a: Range, b: Range): Range => ({ from: a.from < b.from ? a.from : b.from, to: a.to > b.to ? a.to : b.to })
const todayISO = () => new Date().toISOString().slice(0, 10)

export function PickerBody({ initial, min, max, onApply, onCancel }: Props) {
  const t = useT()
  const lang = useLocale()
  const narrow = useNarrow()
  const panelCount = narrow ? 1 : 2
  const [view, setView] = useState<'monthly' | 'yearly'>('monthly')
  const [pattern, setPattern] = useState<Pattern>('4-5-4')
  const [weekMode, setWeekMode] = useState(false)
  const [sel, setSel] = useState<Range | null>(initial)
  const [anchor, setAnchor] = useState<Range | null>(null)
  const [hover, setHover] = useState<Range | null>(null)
  const [rawYm, setRawYm] = useState(() => monthIndexFor(initial.from, { pattern: '4-5-4' }))
  const grid = useRef<HTMLDivElement>(null)
  const today = todayISO()
  const o = { pattern }

  const minYm = monthIndexFor(min, o)
  const maxYm = monthIndexFor(max, o)
  const ym = Math.max(minYm, Math.min(rawYm, Math.max(minYm, maxYm - (panelCount - 1))))
  const fy = Math.floor(ym / 12)
  const years = useMemo(() => fiscalYearsOverlapping(min, max, o), [min, max, pattern]) // eslint-disable-line react-hooks/exhaustive-deps
  const Y = getFiscalYear(fy, o)

  // Rentang yang digambar: pratinjau hover (hull jangkar+hover) atau pilihan final.
  const shown: Range | null = anchor && hover ? hull(anchor, hover) : sel
  const clip = (from: string, to: string): Range | null => {
    const r = { from: from < min ? min : from, to: to > max ? max : to }
    return r.from > r.to ? null : r
  }
  const covers = (from: string, to: string) => {
    const c = clip(from, to)
    return !!c && !!shown && c.from >= shown.from && c.to <= shown.to
  }
  const unitPick = (from: string, to: string) => {
    const c = clip(from, to)
    if (!c) return
    if (!anchor) {
      setAnchor(c)
      setHover(c)
      setSel(null)
    } else {
      setSel(hull(anchor, c))
      setAnchor(null)
      setHover(null)
    }
  }
  const unitHover = (from: string, to: string) => {
    if (!anchor) return
    const c = clip(from, to)
    if (c) setHover(c)
  }
  const goTo = (v: number) => setRawYm(v)
  const changePattern = (p: Pattern) => {
    const visible = getFiscalYear(fy, o).months[ym % 12].start
    setPattern(p)
    setRawYm(monthIndexFor(visible, { pattern: p }))
  }

  const complete = sel !== null && anchor === null
  const startText = sel ? fmtShort(lang, sel.from, true) : anchor ? fmtShort(lang, anchor.from, true) : '—'
  const endText = sel ? fmtShort(lang, sel.to, true) : anchor ? t('datepicker.pickEnd') : '—'

  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    const iso = (e.target as HTMLElement).dataset?.iso
    if (step === undefined || !iso) return
    e.preventDefault()
    let next = addDays(iso, step)
    for (let i = 0; i < 7; i++) {
      const btn = grid.current?.querySelector<HTMLButtonElement>(`[data-iso="${next}"]`)
      if (btn && !btn.disabled) return btn.focus()
      if (btn) next = addDays(next, step)
      else return
    }
  }

  const sideBtn = (on: boolean) => ({
    type: 'button' as const,
    'aria-pressed': on,
    h: narrow ? '8' : '9',
    px: '3',
    textAlign: 'left' as const,
    borderRadius: 'lg',
    fontSize: narrow ? '13px' : '14px',
    fontWeight: on ? 'semibold' : 'medium',
    bg: on ? 'bg.subtle' : 'transparent',
    borderWidth: narrow ? '1px' : '0',
    borderColor: on ? 'accent.solid' : 'border.subtle',
    cursor: 'pointer',
    _hover: { bg: 'bg.subtle' },
    _focusVisible: focusRing,
  })
  const caption = (txt: string) => (narrow ? null : (
    <Box fontSize="11px" letterSpacing=".06em" textTransform="uppercase" color="fg.muted" px="3">{txt}</Box>
  ))

  const sidebar = (
    <Flex direction={narrow ? 'row' : 'column'} wrap="wrap" gap={narrow ? '2' : '0.5'} align={narrow ? 'center' : 'stretch'} p={narrow ? '3' : '14px 10px'} borderRightWidth={narrow ? '0' : '1px'} borderBottomWidth={narrow ? '1px' : '0'} borderColor="border.subtle" alignContent="flex-start">
      <Flex direction={narrow ? 'row' : 'column'} gap={narrow ? '1' : '0.5'} role="group" aria-label={t('datepicker.view')}>
        {caption(t('datepicker.view'))}
        <chakra.button {...sideBtn(view === 'monthly')} onClick={() => setView('monthly')}>{t('datepicker.viewMonthly')}</chakra.button>
        <chakra.button {...sideBtn(view === 'yearly')} onClick={() => setView('yearly')}>{t('datepicker.viewYearly')}</chakra.button>
      </Flex>
      <Flex direction={narrow ? 'row' : 'column'} gap={narrow ? '1' : '0.5'} mt={narrow ? '0' : '3'} ml={narrow ? 'auto' : '0'} role="group" aria-label={t('datepicker.pattern')}>
        {caption(t('datepicker.pattern'))}
        {(Object.keys(PATTERNS) as Pattern[]).sort().map((p) => (
          <chakra.button key={p} {...sideBtn(pattern === p)} onClick={() => changePattern(p)}>{p}</chakra.button>
        ))}
      </Flex>
    </Flex>
  )

  const chip = (on: boolean, current = false) => ({
    type: 'button' as const,
    h: '34px',
    px: '3.5',
    borderRadius: 'lg',
    fontSize: '13px',
    fontWeight: 'medium',
    cursor: 'pointer',
    borderWidth: '1px',
    borderColor: on || current ? 'accent.solid' : 'border.subtle',
    bg: on ? 'accent.solid' : 'bg.panel',
    color: on ? 'accent.contrast' : current ? 'accent.solid' : 'fg.default',
    _focusVisible: focusRing,
  })

  const topRow = (
    <Flex align="center" gap="2" px={narrow ? '3' : '5'} pt="3.5" minH="9" wrap="wrap">
      <chakra.button {...chip(weekMode)} aria-pressed={weekMode} onClick={() => setWeekMode((v) => !v)}>{t('datepicker.week')}</chakra.button>
      {view === 'monthly' ? (
        <chakra.select aria-label={t('datepicker.fiscalYear')} value={fy} onChange={(e) => goTo(Number(e.target.value) * 12)} h="34px" px="2.5" borderWidth="1px" borderColor="border.subtle" borderRadius="lg" bg="bg.panel" color="fg.default" fontSize="13px" fontWeight="medium" cursor="pointer" _focusVisible={focusRing}>
          {years.map((y) => <option key={y} value={y}>{t('datepicker.fyOption', { y })}</option>)}
        </chakra.select>
      ) : (
        <Flex gap="1.5" wrap="wrap">
          {years.map((y) => {
            const F = getFiscalYear(y, o)
            return (
              <chakra.button key={y} {...chip(covers(F.start, F.end), y === fy)} borderRadius="pill" aria-label={t('datepicker.fyChip', { y })} aria-pressed={covers(F.start, F.end)} onClick={() => { unitPick(F.start, F.end); goTo(y * 12) }} onMouseEnter={() => unitHover(F.start, F.end)} onFocus={() => unitHover(F.start, F.end)}>{y}</chakra.button>
            )
          })}
        </Flex>
      )}
      <Box ml="auto" fontSize="12px" color="fg.muted">
        {Y.is53 ? t('datepicker.weeks53', { n: Y.weeks }) : t('datepicker.weeks52', { n: Y.weeks })}
      </Box>
    </Flex>
  )

  const navBtn = (dir: 'prev' | 'next', enabled: boolean) => (
    <chakra.button type="button" aria-label={t(dir === 'prev' ? 'datepicker.prev' : 'datepicker.next')} disabled={!enabled} h="34px" borderWidth="1px" borderColor="border.subtle" borderRadius="lg" bg="bg.panel" color="fg.default" fontSize="16px" cursor="pointer" _disabled={{ opacity: 0.35, cursor: 'not-allowed' }} _focusVisible={focusRing} onClick={() => goTo(dir === 'prev' ? ym - 1 : ym + 1)}>
      {dir === 'prev' ? '‹' : '›'}
    </chakra.button>
  )

  const renderPanel = (k: number) => {
    const pym = ym + k
    const PY: FiscalYear = getFiscalYear(Math.floor(pym / 12), o)
    const m = PY.months[pym % 12]
    const title = t('datepicker.monthTitle', { month: monthName(lang, calendarMonthOf(m.index, FISCAL_START_MONTH)), weeks: m.weeks, fy: PY.fiscalYear })
    const span = `${fmtShort(lang, m.start)} – ${fmtShort(lang, m.end, true)}`
    const hasPrev = k === 0
    const hasNext = k === panelCount - 1
    const rows = []
    for (let w = m.firstWeek; w <= m.lastWeek; w++) {
      const W = getWeekRange(PY, w)
      const wc = clip(W.start, W.end)
      const full = covers(W.start, W.end)
      rows.push(
        <Grid key={w} gridTemplateColumns="34px repeat(7, minmax(0, 1fr))">
          <chakra.button type="button" disabled={!wc} aria-label={t('datepicker.selectWeek', { n: w })} title={t('datepicker.selectWeek', { n: w })} h="9" borderRadius="lg" fontSize="11px" fontWeight="medium" cursor="pointer" bg={full ? 'accent.solid' : 'transparent'} color={full ? 'accent.contrast' : 'fg.muted'} _disabled={{ opacity: 0.4, cursor: 'not-allowed' }} _focusVisible={focusRing} onClick={() => unitPick(W.start, W.end)} onMouseEnter={() => unitHover(W.start, W.end)}>
            {t('datepicker.weekCell', { n: w })}
          </chakra.button>
          {Array.from({ length: 7 }, (_, i) => {
            const iso = addDays(W.start, i)
            const out = iso < min || iso > max
            const inR = !!shown && iso >= shown.from && iso <= shown.to
            const edge = !!shown && (iso === shown.from || iso === shown.to)
            const first = iso.slice(8) === '01'
            const range = weekMode ? W : { start: iso, end: iso }
            return (
              <chakra.button key={iso} type="button" data-iso={iso} disabled={out} aria-label={fmtFull(lang, iso)} aria-pressed={inR} position="relative" h="9" borderRadius={edge ? '9px' : inR ? '0' : 'lg'} fontSize="13px" fontWeight={edge ? 'semibold' : 'normal'} cursor="pointer" display="flex" alignItems="center" justifyContent="center" bg={inR ? (edge ? 'accent.solid' : 'accent.subtle') : i === 0 || i === 6 ? 'bg.subtle' : 'transparent'} color={edge ? 'accent.contrast' : out ? 'fg.muted' : 'fg.default'} boxShadow={iso === today && !edge ? 'inset 0 0 0 1.5px var(--chakra-colors-accent-solid)' : undefined} _disabled={{ opacity: 0.4, cursor: 'not-allowed' }} _focusVisible={focusRing} onClick={() => unitPick(range.start, range.end)} onMouseEnter={() => unitHover(range.start, range.end)} onFocus={() => unitHover(range.start, range.end)}>
                <span aria-hidden>{Number(iso.slice(8))}</span>
                {first && <Box as="span" aria-hidden position="absolute" bottom="3px" left="50%" ml="-2px" w="4px" h="4px" borderRadius="full" bg={edge ? 'accent.contrast' : 'accent.solid'} />}
              </chakra.button>
            )
          })}
        </Grid>,
      )
    }
    return (
      <Grid key={k} p={narrow ? '3' : '14px 18px 6px'} gap="2" alignContent="start" minW="0">
        <Grid gridTemplateColumns="34px minmax(0, 1fr) 34px" alignItems="center" gap="1">
          {hasPrev ? navBtn('prev', ym > minYm) : <span />}
          <chakra.button type="button" aria-label={`${t('datepicker.selectMonth')} ${monthName(lang, calendarMonthOf(m.index, FISCAL_START_MONTH))}`} title={t('datepicker.selectMonth')} minH="34px" borderRadius="lg" fontSize="14px" fontWeight="semibold" lineHeight="1.15" cursor="pointer" _hover={{ bg: 'bg.subtle' }} _focusVisible={focusRing} onClick={() => unitPick(m.start, m.end)} onMouseEnter={() => unitHover(m.start, m.end)}>
            {title}
            <Box as="span" display="block" fontSize="11px" fontWeight="normal" color="fg.muted">{span}</Box>
          </chakra.button>
          {hasNext ? navBtn('next', pym < maxYm) : <span />}
        </Grid>
        <Grid gridTemplateColumns="34px repeat(7, minmax(0, 1fr))" fontSize="12px" color="fg.muted" textAlign="center">
          <Box py="1">{t('datepicker.weekHeader')}</Box>
          {DOW_KEYS.map((key) => <Box key={key} py="1">{t(`datepicker.${key}`)}</Box>)}
        </Grid>
        <Grid gap="0.5">{rows}</Grid>
      </Grid>
    )
  }

  const tile = (on: boolean) => ({
    type: 'button' as const,
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '0.5',
    textAlign: 'left' as const,
    px: '2.5',
    py: '2',
    borderWidth: '1px',
    borderColor: on ? 'accent.solid' : 'border.subtle',
    borderRadius: 'lg',
    fontSize: '13px',
    cursor: 'pointer',
    bg: on ? 'accent.solid' : 'bg.panel',
    color: on ? 'accent.contrast' : 'fg.default',
    'aria-pressed': on,
    _focusVisible: focusRing,
  })

  const yearly = (
    <Grid p={narrow ? '3' : '4 20px'} gridTemplateColumns={narrow ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))'} gap="3" alignContent="start">
      {Y.quarters.map((q) => (
        <Grid key={q.quarter} gap="1.5" alignContent="start">
          <chakra.button {...tile(covers(q.start, q.end))} fontWeight="semibold" aria-label={t('datepicker.selectQuarter', { n: q.quarter })} onClick={() => unitPick(q.start, q.end)} onMouseEnter={() => unitHover(q.start, q.end)} onFocus={() => unitHover(q.start, q.end)}>
            <span>{t('datepicker.quarterTile', { n: q.quarter })}</span>
            <Box as="span" fontWeight="normal" fontSize="11px" opacity={0.75}>{t('datepicker.quarterWeeks', { n: q.lastWeek - q.firstWeek + 1 })}</Box>
          </chakra.button>
          {q.months.map((m) => {
            const name = monthName(lang, calendarMonthOf(m.index, FISCAL_START_MONTH))
            return (
              <chakra.button key={m.index} {...tile(covers(m.start, m.end))} aria-label={t('datepicker.selectMonthTile', { name })} onClick={() => unitPick(m.start, m.end)} onMouseEnter={() => unitHover(m.start, m.end)} onFocus={() => unitHover(m.start, m.end)}>
                <Box as="span" fontWeight="medium">{name}</Box>
                <Box as="span" fontSize="11px" opacity={0.7}>{t('datepicker.monthTileMeta', { weeks: m.weeks, span: `${fmtShort(lang, m.start)} – ${fmtShort(lang, m.end)}` })}</Box>
              </chakra.button>
            )
          })}
        </Grid>
      ))}
    </Grid>
  )

  const box = { h: '9', minW: narrow ? '0' : '112px', display: 'flex', alignItems: 'center', px: '3', borderWidth: '1px', borderColor: 'border.subtle', borderRadius: 'lg', fontSize: '13px', flex: narrow ? '1' : undefined } as const

  return (
    <Grid gridTemplateColumns={narrow ? 'minmax(0, 1fr)' : '168px minmax(0, 1fr)'} minW="0">
      {sidebar}
      <Grid minW="0" gridTemplateRows="auto minmax(0, 1fr) auto">
        {topRow}
        {view === 'monthly' ? (
          <Grid ref={grid} onKeyDown={onGridKey} gridTemplateColumns={`repeat(${panelCount}, minmax(0, 1fr))`} minW="0">
            {Array.from({ length: panelCount }, (_, k) => renderPanel(k))}
          </Grid>
        ) : yearly}
        <Flex align="center" gap="2" px={narrow ? '3' : '5'} py="3" borderTopWidth="1px" borderColor="border.subtle" wrap="wrap" aria-live="polite" position="sticky" bottom="0" bg="bg.panel" zIndex="1">
          <Box {...box} data-testid="picker-start" aria-label={t('datepicker.startDate')} role="group">{startText}</Box>
          <Box as="span" color="fg.muted" aria-hidden>–</Box>
          <Box {...box} data-testid="picker-end" aria-label={t('datepicker.endDate')} role="group">{endText}</Box>
          <Flex ml="auto" gap="2">
            <chakra.button type="button" h="9" px="3.5" borderWidth="1px" borderColor="border.subtle" bg="bg.panel" borderRadius="lg" fontSize="13px" fontWeight="medium" cursor="pointer" _hover={{ bg: 'bg.subtle' }} _focusVisible={focusRing} onClick={onCancel}>{t('datepicker.cancel')}</chakra.button>
            <chakra.button type="button" h="9" px="4" borderRadius="lg" fontSize="13px" fontWeight="medium" bg="accent.solid" color="accent.contrast" cursor="pointer" disabled={!complete} _disabled={{ opacity: 0.45, cursor: 'not-allowed' }} _focusVisible={focusRing} onClick={() => sel && complete && onApply(sel)}>{t('datepicker.apply')}</chakra.button>
          </Flex>
        </Flex>
      </Grid>
    </Grid>
  )
}
