import { Box, chakra, Flex, Grid } from '@chakra-ui/react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useLocale, useT } from '../../i18n'
import {
  addDays,
  calendarYearsOverlapping,
  dayOfWeek,
  fiscalYearsOverlapping,
  getFiscalYear,
  getWeekRange,
  gregorianMonthAt,
  gregorianMonthIndexFor,
  gregorianYear,
  monthIndexFor,
  PATTERNS,
  type FiscalYear,
  type Pattern,
} from '../../lib/retailCalendar'
import { calendarMonthOf, fmtFull, fmtShort, monthName } from './format'
import { useNarrow } from './useNarrow'

/** 'calendar' = tanpa pola ritel: bulan dan tahun Gregorian biasa. */
type Mode = Pattern | 'calendar'

/** Satu baris minggu pada panel bulan: `n` nomor minggu ritel (null di mode kalender), `from`/`to` rentang yang dipilih tombol minggu. */
interface Row {
  n: number | null
  rowStart: string
  from: string
  to: string
}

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
/** Tanggal kalender LOKAL (bukan UTC) sebagai ISO, untuk cincin "hari ini". */
const todayISO = () => {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const srOnly = { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' } as const

/**
 * Isi popover. Konten popover hanya dipasang saat terbuka, jadi pola (4-5-4) dan mode Minggu
 * kembali ke default setiap kali dibuka (disengaja; sama seperti nilai awal pilihan).
 */
export function PickerBody({ initial, min, max, onApply, onCancel }: Props) {
  const t = useT()
  const lang = useLocale()
  const narrow = useNarrow()
  const panelCount = narrow ? 1 : 2
  const [view, setView] = useState<'monthly' | 'yearly'>('monthly')
  const [pattern, setPattern] = useState<Mode>('4-5-4')
  const [weekMode, setWeekMode] = useState(false)
  const [sel, setSel] = useState<Range | null>(initial)
  const [anchor, setAnchor] = useState<Range | null>(null)
  // Jangkar dari unit (minggu/bulan/kuartal/TF, atau lebih dari satu hari) sudah cukup sebagai pilihan LENGKAP.
  const [anchorUnit, setAnchorUnit] = useState(false)
  const [hover, setHover] = useState<Range | null>(null)
  const [focusIso, setFocusIso] = useState<string | null>(null) // hari bertabindex 0 (roving)
  const [rawYm, setRawYm] = useState(() => monthIndexFor(initial.from, { pattern: '4-5-4' }))
  const grid = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<string | null>(null)
  const today = todayISO()
  const cal = pattern === 'calendar'
  const o = { pattern: cal ? ('4-5-4' as Pattern) : pattern }
  const mIdx = (iso: string) => (cal ? gregorianMonthIndexFor(iso) : monthIndexFor(iso, o))

  const minYm = mIdx(min)
  const maxYm = mIdx(max)
  const ym = Math.max(minYm, Math.min(rawYm, Math.max(minYm, maxYm - (panelCount - 1))))
  const fy = Math.floor(ym / 12)
  const years = useMemo(() => (cal ? calendarYearsOverlapping(min, max) : fiscalYearsOverlapping(min, max, o)), [min, max, pattern]) // eslint-disable-line react-hooks/exhaustive-deps
  // Deretan tahun yang ditampilkan lebih lebar dari data (5 sebelum, 2 sesudah, dihitung dari tahun data terakhir); hanya yang beririsan dengan data yang aktif.
  const allYears = useMemo(() => {
    if (years.length === 0) return years
    const last = years[years.length - 1]
    return Array.from({ length: 8 }, (_, i) => last - 5 + i)
  }, [years])
  const Y = getFiscalYear(fy, o)
  const yearInfo = (y: number) => {
    if (cal) {
      const G = gregorianYear(y)
      return { start: G.start, end: G.end }
    }
    const F = getFiscalYear(y, o)
    return { start: F.start, end: F.end }
  }

  // Rentang yang digambar: pratinjau hover (hull jangkar+hover) atau pilihan final.
  const shown: Range | null = anchor && hover ? hull(anchor, hover) : sel
  const clip = (from: string, to: string): Range | null => {
    const r = { from: from < min ? min : from, to: to > max ? max : to }
    return r.from > r.to ? null : r
  }
  const coversIn = (r: Range | null, from: string, to: string) => {
    const c = clip(from, to)
    return !!c && !!r && c.from >= r.from && c.to <= r.to
  }
  const covers = (from: string, to: string) => coversIn(shown, from, to) // visual (termasuk pratinjau hover)
  // Pilihan yang sudah tersimpan/jangkar; dasar aria-pressed (tidak mengikuti hover atau fokus).
  const committed: Range | null = sel ?? anchor
  const coversC = (from: string, to: string) => coversIn(committed, from, to)
  const unitPick = (from: string, to: string, unit = true) => {
    const c = clip(from, to)
    if (!c) return
    if (!anchor) {
      setAnchor(c)
      setAnchorUnit(unit || c.from !== c.to)
      setHover(c)
      setSel(null)
    } else {
      setSel(hull(anchor, c))
      setAnchor(null)
      setAnchorUnit(false)
      setHover(null)
    }
  }
  const unitHover = (from: string, to: string) => {
    if (!anchor) return
    const c = clip(from, to)
    if (c) setHover(c)
  }
  const goTo = (v: number) => setRawYm(v)
  const goTo12 = (y: number) => setRawYm(y * 12)
  /**
   * Klik chip tahun retail: selalu berpindah ke TR itu. Tanpa jangkar tertunda, TR (terpotong ke data)
   * menjadi pilihan LENGKAP (jangkar null, Terapkan aktif); dengan jangkar tertunda, klik melengkapi
   * rentang sebagai hull. Klik hari/kartu sesudah pilihan lengkap memulai pilihan BARU yang menggantikan.
   */
  const pickFiscalYear = (y: number) => {
    const F = yearInfo(y)
    goTo(y * 12)
    if (anchor) return unitPick(F.start, F.end)
    const c = clip(F.start, F.end)
    if (c) {
      setSel(c)
      setHover(null)
    }
  }
  // Pola mengganti batas bulan; indeks bulan yang tampil dipertahankan (seperti desain), tidak dicari ulang lewat tanggal.
  // Berpindah dari/ke mode kalender mengubah arti indeks bulan: cari ulang bulan yang memuat pertengahan bulan panel kiri.
  const changePattern = (p: Mode) => {
    if ((p === 'calendar') !== cal) {
      const from = addDays(spans[0].mStart, 14) // tengah bulan: awal bulan ritel bisa jatuh di bulan kalender sebelumnya
      setRawYm(p === 'calendar' ? gregorianMonthIndexFor(from) : monthIndexFor(from, { pattern: p }))
    }
    setPattern(p)
  }

  /** Bulan pada indeks `pym`: tanggal awal/akhir bulan, deskripsi baris minggu, dan teks judul. */
  const monthOf = (pym: number) => {
    if (cal) {
      const G = gregorianMonthAt(pym)
      const gridStart = addDays(G.start, -dayOfWeek(G.start))
      const rows: Row[] = []
      for (let rs = gridStart; rs <= G.end; rs = addDays(rs, 7)) {
        const re = addDays(rs, 6)
        rows.push({ n: null, rowStart: rs, from: rs < G.start ? G.start : rs, to: re > G.end ? G.end : re })
      }
      return { pym, mStart: G.start, mEnd: G.end, start: G.start, end: G.end, rows, name: monthName(lang, G.index), year: G.year, weeks: 0 }
    }
    const PY: FiscalYear = getFiscalYear(Math.floor(pym / 12), o)
    const m = PY.months[pym % 12]
    const rows: Row[] = []
    for (let w = m.firstWeek; w <= m.lastWeek; w++) {
      const W = getWeekRange(PY, w)
      rows.push({ n: w, rowStart: W.start, from: W.start, to: W.end })
    }
    return { pym, mStart: m.start, mEnd: m.end, start: rows[0].from, end: rows[rows.length - 1].to, rows, name: monthName(lang, calendarMonthOf(m.index, FISCAL_START_MONTH)), year: PY.fiscalYear, weeks: m.weeks }
  }
  // Panel yang tampil dan rentang hari yang dirender (mode ritel: selaras minggu; kalender: hari dalam bulan).
  const spans = Array.from({ length: panelCount }, (_, k) => monthOf(ym + k))
  const usable = (iso: string) => iso >= min && iso <= max && spans.some((s) => iso >= s.start && iso <= s.end)
  const rovingIso = (() => {
    for (const c of [focusIso, sel?.from, anchor?.from]) if (c && usable(c)) return c
    for (let i = 0, d = spans[0].start; d <= spans[0].end && i < 42; i++, d = addDays(d, 1)) if (usable(d)) return d
    return null
  })()
  const maxLeftYm = Math.max(minYm, maxYm - (panelCount - 1))
  const dayBtn = (iso: string) => grid.current?.querySelector<HTMLButtonElement>(`[data-iso="${iso}"]`) ?? null
  useEffect(() => {
    const target = pendingFocus.current
    if (!target) return
    pendingFocus.current = null
    const b = dayBtn(target)
    if (b && !b.disabled) b.focus()
  })

  // Pilihan yang berlaku: pilihan final, atau jangkar unit (lengkap dengan sendirinya). Jangkar HARI menunggu klik kedua.
  const effective: Range | null = sel ?? (anchor && anchorUnit ? anchor : null)
  const complete = effective !== null
  const startText = effective ? fmtShort(lang, effective.from, true) : anchor ? fmtShort(lang, anchor.from, true) : '—'
  const endText = effective ? fmtShort(lang, effective.to, true) : anchor ? t('datepicker.pickEnd') : '—'

  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const iso = (e.target as HTMLElement).dataset?.iso
    if (!iso) return
    const dow = Number((e.target as HTMLElement).dataset?.dow ?? 0)
    const arrow = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    if (arrow !== undefined) {
      e.preventDefault()
      let next = iso
      for (let i = 0; i < 7; i++) {
        next = addDays(next, arrow)
        const btn = dayBtn(next)
        if (btn) {
          if (!btn.disabled) return btn.focus()
          continue
        }
        // Di luar panel yang tampil: geser satu bulan bila navigasi mengizinkan, fokus menyusul setelah render.
        const dir = next < spans[0].start ? -1 : 1
        if (dir < 0 ? ym > minYm : ym < maxLeftYm) {
          pendingFocus.current = next
          setRawYm(ym + dir)
        }
        return
      }
      return
    }
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      const home = e.key === 'Home'
      let target = addDays(iso, home ? -dow : 6 - dow)
      for (let i = 0; i < 7; i++) {
        const btn = dayBtn(target)
        if (btn && !btn.disabled) return btn.focus()
        target = addDays(target, home ? 1 : -1)
      }
      return
    }
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault()
      const dir = e.key === 'PageUp' ? -1 : 1
      const target = mIdx(iso) + dir
      if (target < minYm || target > maxYm) return
      const tStart = monthOf(target).mStart
      const to = tStart < min ? min : tStart > max ? max : tStart
      if (target < ym || target > ym + panelCount - 1) {
        pendingFocus.current = to
        setRawYm(dir > 0 ? target - (panelCount - 1) : target)
      } else dayBtn(to)?.focus()
    }
  }

  const sideBtn = (on: boolean) => ({
    type: 'button' as const,
    'aria-pressed': on,
    h: narrow ? '8' : '7',
    px: narrow ? '2' : '2.5',
    textAlign: 'left' as const,
    borderRadius: 'lg',
    fontSize: narrow ? '13px' : '14px',
    fontWeight: on ? 'semibold' : 'medium',
    bg: on ? 'accent.subtle' : 'transparent',
    color: on ? 'accent.fg' : 'fg.default',
    borderWidth: narrow ? '1px' : '0',
    borderColor: on ? 'accent.solid' : 'border.subtle',
    cursor: 'pointer',
    _hover: { bg: on ? 'accent.subtle' : 'bg.subtle' },
    _focusVisible: focusRing,
  })
  const caption = (txt: string) => (narrow ? null : (
    <Box fontSize="12px" color="fg.muted" px="2.5">{txt}</Box>
  ))

  const sidebar = (
    <Flex direction={narrow ? 'row' : 'column'} wrap="wrap" gap={narrow ? '1' : '0.5'} align={narrow ? 'center' : 'stretch'} p={narrow ? '2' : '8px 6px'} borderRightWidth={narrow ? '0' : '1px'} borderBottomWidth={narrow ? '1px' : '0'} borderColor="border.subtle" alignContent="flex-start">
      <Flex direction={narrow ? 'row' : 'column'} gap={narrow ? '1' : '0.5'} role="group" aria-label={t('datepicker.view')}>
        {caption(t('datepicker.view'))}
        <chakra.button {...sideBtn(view === 'monthly')} onClick={() => setView('monthly')}>{t('datepicker.viewMonthly')}</chakra.button>
        <chakra.button {...sideBtn(view === 'yearly')} onClick={() => setView('yearly')}>{t('datepicker.viewYearly')}</chakra.button>
      </Flex>
      <Flex direction={narrow ? 'row' : 'column'} gap={narrow ? '1' : '0.5'} mt={narrow ? '0' : '2'} role="group" aria-label={t('datepicker.pattern')}>
        {caption(t('datepicker.pattern'))}
        {(['calendar', ...(Object.keys(PATTERNS) as Pattern[]).sort()] as Mode[]).map((p) => (
          <chakra.button key={p} {...sideBtn(pattern === p)} onClick={() => changePattern(p)}>{p === 'calendar' ? t('datepicker.patternCalendar') : p}</chakra.button>
        ))}
      </Flex>
    </Flex>
  )

  const yearLabel = cal ? t('datepicker.year') : t('datepicker.fiscalYear')
  const yearHint = cal ? t('datepicker.calendarYearHint') : t('datepicker.retailYearHint')

  // Pil: dasar sama untuk tahun dan bulan. Navigasi (tahun terlihat) memakai biru lembut; pilihan (bulan/tahun terpilih) memakai biru solid.
  const pillBase = {
    type: 'button' as const,
    h: '8',
    px: '2.5',
    borderRadius: 'pill',
    borderWidth: '0',
    fontSize: '13px',
    whiteSpace: 'nowrap' as const,
    cursor: 'pointer',
    _focusVisible: focusRing,
    _disabled: { opacity: 0.35, cursor: 'not-allowed' },
  }
  const softPill = (on: boolean) => ({
    ...pillBase,
    bg: on ? 'blue.subtle' : 'transparent',
    color: on ? 'blue.fg' : 'fg.muted',
    fontWeight: on ? 'semibold' : 'normal',
    _hover: { bg: on ? 'blue.subtle' : 'bg.muted' },
  })
  const solidPill = (on: boolean) => ({
    ...pillBase,
    bg: on ? 'accent.solid' : 'transparent',
    color: on ? 'accent.contrast' : 'fg.default',
    fontWeight: 'medium',
    _hover: { bg: on ? 'accent.solid' : 'bg.muted' },
  })
  const track = { p: '1', gap: '1', borderRadius: 'pill', bg: 'bg.subtle', overflowX: 'auto' as const, maxW: '100%' }

  // Pil bulan untuk tahun terpilih: satu klik memilih seluruh bulan; klik pil lain melengkapi rentang (hull), sama seperti kartu bulan.
  const yearMonths = cal
    ? gregorianYear(fy).quarters.flatMap((q) => q.months.map((m) => ({ key: m.index, name: monthName(lang, m.index), start: m.start, end: m.end })))
    : Y.months.map((m) => ({ key: m.index, name: monthName(lang, calendarMonthOf(m.index, FISCAL_START_MONTH)), start: m.start, end: m.end }))

  const yearPills = view === 'monthly' ? (
    <Flex {...track} w="fit-content" role="group" aria-label={yearLabel} aria-description={yearHint} title={yearHint}>
      {allYears.map((y) => (
        <chakra.button key={y} data-year-pill={y} {...softPill(y === fy)} aria-pressed={y === fy} disabled={!years.includes(y)} onClick={() => goTo12(y)}>
          {cal ? String(y) : t('datepicker.fyOption', { y })}
        </chakra.button>
      ))}
    </Flex>
  ) : (
    <Flex {...track} w="fit-content" role="group" aria-label={yearLabel} aria-description={yearHint} title={yearHint}>
      {allYears.map((y) => {
        const avail = years.includes(y)
        const F = avail ? yearInfo(y) : { start: min, end: min }
        const on = avail && covers(F.start, F.end)
        return (
          <chakra.button key={y} {...(on ? solidPill(true) : softPill(y === fy))} aria-label={t(cal ? 'datepicker.calYearChip' : 'datepicker.fyChip', { y })} aria-pressed={avail && coversC(F.start, F.end)} aria-current={y === fy ? 'true' : undefined} disabled={!avail} onClick={() => pickFiscalYear(y)} onMouseEnter={() => unitHover(F.start, F.end)} onFocus={() => unitHover(F.start, F.end)}>{y}</chakra.button>
        )
      })}
    </Flex>
  )

  const monthPills = view === 'monthly' && (
    <Grid {...track} gridTemplateColumns={narrow ? 'repeat(6, minmax(0, 1fr))' : 'repeat(12, minmax(0, 1fr))'} role="group" aria-label={t('datepicker.monthPills')} data-testid="month-pills" borderRadius={narrow ? 'xl' : 'pill'}>
      {yearMonths.map((m, i) => (
        <chakra.button key={m.key} data-month-pill={i} {...solidPill(covers(m.start, m.end))} px="0" aria-label={t('datepicker.selectMonthTile', { name: m.name })} aria-pressed={coversC(m.start, m.end)} disabled={!clip(m.start, m.end)} onClick={() => { goTo(fy * 12 + i); unitPick(m.start, m.end) }} onMouseEnter={() => unitHover(m.start, m.end)} onFocus={() => unitHover(m.start, m.end)}>
          {m.name.slice(0, 3)}
        </chakra.button>
      ))}
    </Grid>
  )

  const toolbar = (
    <Flex direction="column" gap="2" px={narrow ? '3' : '5'} pt="3" pb="1">
      {yearPills}
      {monthPills}
      <Flex align="center" justify="space-between" gap="3" wrap="wrap">
        <Box fontSize="12px" color="fg.muted">
          {cal ? t('datepicker.calYearDays', { y: fy, n: gregorianYear(fy).days }) : Y.is53 ? t('datepicker.weeks53', { n: Y.weeks, fy: Y.fiscalYear }) : t('datepicker.weeks52', { n: Y.weeks, fy: Y.fiscalYear })}
        </Box>
        <chakra.button {...softPill(weekMode)} bg={weekMode ? 'blue.subtle' : 'bg.subtle'} h="7" px="3" aria-pressed={weekMode} onClick={() => setWeekMode((v) => !v)}>{t('datepicker.week')}</chakra.button>
      </Flex>
    </Flex>
  )

  const navBtn = (dir: 'prev' | 'next', enabled: boolean) => (
    <chakra.button type="button" aria-label={t(dir === 'prev' ? 'datepicker.prev' : 'datepicker.next')} disabled={!enabled} w="8" h="8" justifySelf="center" borderRadius="full" bg="bg.subtle" color="fg.default" fontSize="16px" cursor="pointer" _hover={{ bg: 'bg.muted' }} _disabled={{ opacity: 0.35, cursor: 'not-allowed' }} _focusVisible={focusRing} onClick={() => goTo(dir === 'prev' ? ym - 1 : ym + 1)}>
      {dir === 'prev' ? '‹' : '›'}
    </chakra.button>
  )

  const renderPanel = (k: number) => {
    const { pym, mStart, mEnd, rows: weekRows, name, year, weeks } = spans[k]
    const title = cal ? t('datepicker.calMonthTitle', { month: name, y: year }) : t('datepicker.monthTitle', { month: name, weeks, fy: year })
    const span = `${fmtShort(lang, mStart)} – ${fmtShort(lang, mEnd, true)}`
    const hasPrev = k === 0
    const hasNext = k === panelCount - 1
    const rows = weekRows.map((W) => {
      const wc = clip(W.from, W.to)
      const full = covers(W.from, W.to)
      const wkey = W.rowStart
      return (
        <Grid key={wkey} gridTemplateColumns={cal ? 'repeat(7, minmax(0, 1fr))' : '36px repeat(7, minmax(0, 1fr))'}>
          {!cal && W.n !== null && (
            <chakra.button type="button" disabled={!wc} aria-pressed={coversC(W.from, W.to)} aria-label={t('datepicker.selectWeek', { n: W.n })} title={t('datepicker.selectWeek', { n: W.n })} h="8" borderRadius="lg" fontSize="11px" fontWeight="medium" cursor="pointer" bg={full ? 'accent.subtle' : 'transparent'} color={full ? 'accent.fg' : 'fg.muted'} _disabled={{ opacity: 0.4, cursor: 'not-allowed' }} _focusVisible={focusRing} onClick={() => unitPick(W.from, W.to)} onMouseEnter={() => unitHover(W.from, W.to)} onFocus={() => unitHover(W.from, W.to)}>
              {t('datepicker.weekCell', { n: W.n })}
            </chakra.button>
          )}
          {Array.from({ length: 7 }, (_, i) => {
            const iso = addDays(W.rowStart, i)
            // Mode kalender: hari di luar bulan ini dikosongkan (tidak ada tombol).
            if (cal && (iso < mStart || iso > mEnd)) return <Box key={iso} aria-hidden />
            const out = iso < min || iso > max
            const inR = !!shown && iso >= shown.from && iso <= shown.to
            const edge = !!shown && (iso === shown.from || iso === shown.to)
            const pressed = !!committed && iso >= committed.from && iso <= committed.to
            const isStart = !!committed && iso === committed.from
            const isEnd = !!committed && iso === committed.to
            const date = fmtFull(lang, iso)
            const label = isStart && isEnd ? t('datepicker.dayRangeBoth', { date }) : isStart ? t('datepicker.dayRangeStart', { date }) : isEnd ? t('datepicker.dayRangeEnd', { date }) : date
            const first = iso.slice(8) === '01'
            const range = weekMode ? { start: W.from, end: W.to } : { start: iso, end: iso }
            return (
              <chakra.button key={iso} type="button" data-iso={iso} data-dow={i} tabIndex={iso === rovingIso ? 0 : -1} data-datepicker-roving={iso === rovingIso ? 'true' : undefined} disabled={out} aria-label={label} aria-pressed={pressed} position="relative" h="8" borderRadius={edge ? '9px' : inR ? '0' : 'lg'} fontSize="13px" fontWeight={edge ? 'semibold' : 'normal'} cursor="pointer" display="flex" alignItems="center" justifyContent="center" bg={inR ? (edge ? 'accent.solid' : 'range.fill') : i === 0 || i === 6 ? 'bg.subtle' : 'transparent'} color={edge ? 'accent.contrast' : out ? 'fg.muted' : 'fg.default'} boxShadow={iso === today && !edge ? 'inset 0 0 0 1.5px var(--chakra-colors-accent-solid)' : undefined} _disabled={{ opacity: 0.4, cursor: 'not-allowed' }} _focusVisible={focusRing} onClick={() => unitPick(range.start, range.end, weekMode)} onMouseEnter={() => unitHover(range.start, range.end)} onFocus={() => { setFocusIso(iso); unitHover(range.start, range.end) }}>
                <span aria-hidden>{Number(iso.slice(8))}</span>
                {first && !cal && <Box as="span" aria-hidden position="absolute" bottom="3px" left="50%" ml="-2px" w="4px" h="4px" borderRadius="full" bg={edge ? 'accent.contrast' : 'accent.solid'} />}
              </chakra.button>
            )
          })}
        </Grid>
      )
    })
    return (
      <Grid key={k} p={narrow ? '3' : '8px 16px 2px'} gap="1" alignContent="start" minW="0">
        <Grid gridTemplateColumns="36px minmax(0, 1fr) 36px" alignItems="center" gap="1">
          {hasPrev ? navBtn('prev', ym > minYm) : <span />}
          <chakra.button type="button" aria-pressed={coversC(mStart, mEnd)} aria-label={cal ? t('datepicker.selectCalMonthFull', { month: name, y: year }) : t('datepicker.selectMonthFull', { month: name, fy: year })} title={t('datepicker.selectMonth')} minH="36px" borderRadius="lg" fontSize="14px" fontWeight="semibold" lineHeight="1.15" cursor="pointer" _hover={{ bg: 'bg.subtle' }} _focusVisible={focusRing} onClick={() => unitPick(mStart, mEnd)} onMouseEnter={() => unitHover(mStart, mEnd)} onFocus={() => unitHover(mStart, mEnd)}>
            {title}
            <Box as="span" display="block" fontSize="11px" fontWeight="normal" color="fg.muted">{span}</Box>
          </chakra.button>
          {hasNext ? navBtn('next', pym < maxYm) : <span />}
        </Grid>
        <Grid gridTemplateColumns={cal ? 'repeat(7, minmax(0, 1fr))' : '36px repeat(7, minmax(0, 1fr))'} fontSize="12px" color="fg.muted" textAlign="center">
          {!cal && <Box py="0.5">{t('datepicker.weekHeader')}</Box>}
          {DOW_KEYS.map((key) => <Box key={key} py="0.5">{t(`datepicker.${key}`)}</Box>)}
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
    _disabled: { opacity: 0.4, cursor: 'not-allowed' },
    _focusVisible: focusRing,
  })

  // Kuartal dan bulan tahun `fy` untuk tampilan Tahunan: ritel (minggu) atau Gregorian (hari).
  const tiles = cal
    ? gregorianYear(fy).quarters.map((q) => ({
        n: q.quarter,
        start: q.start,
        end: q.end,
        sub: t('datepicker.quarterDays', { n: q.days }),
        months: q.months.map((m) => ({ key: m.index, name: monthName(lang, m.index), start: m.start, end: m.end, meta: t('datepicker.monthTileMetaCal', { days: m.days, span: `${fmtShort(lang, m.start)} – ${fmtShort(lang, m.end)}` }) })),
      }))
    : Y.quarters.map((q) => ({
        n: q.quarter,
        start: q.start,
        end: q.end,
        sub: t('datepicker.quarterWeeks', { n: q.lastWeek - q.firstWeek + 1 }),
        months: q.months.map((m) => ({ key: m.index, name: monthName(lang, calendarMonthOf(m.index, FISCAL_START_MONTH)), start: m.start, end: m.end, meta: t('datepicker.monthTileMeta', { weeks: m.weeks, span: `${fmtShort(lang, m.start)} – ${fmtShort(lang, m.end)}` }) })),
      }))

  const yearly = (
    <Grid px={narrow ? '3' : '20px'} py={narrow ? '3' : '3'} gridTemplateColumns={narrow ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))'} gap="3" alignContent="start">
      {tiles.map((q) => (
        <Grid key={q.n} gap="1.5" alignContent="start">
          <chakra.button {...tile(covers(q.start, q.end))} aria-pressed={coversC(q.start, q.end)} disabled={!clip(q.start, q.end)} fontWeight="semibold" aria-label={t('datepicker.selectQuarter', { n: q.n })} onClick={() => unitPick(q.start, q.end)} onMouseEnter={() => unitHover(q.start, q.end)} onFocus={() => unitHover(q.start, q.end)}>
            <span>{t('datepicker.quarterTile', { n: q.n })}</span>
            <Box as="span" fontWeight="normal" fontSize="11px" opacity={0.75}>{q.sub}</Box>
          </chakra.button>
          {q.months.map((m) => (
            <chakra.button key={m.key} {...tile(covers(m.start, m.end))} aria-pressed={coversC(m.start, m.end)} disabled={!clip(m.start, m.end)} aria-label={t('datepicker.selectMonthTile', { name: m.name })} onClick={() => unitPick(m.start, m.end)} onMouseEnter={() => unitHover(m.start, m.end)} onFocus={() => unitHover(m.start, m.end)}>
              <Box as="span" fontWeight="medium">{m.name}</Box>
              <Box as="span" fontSize="11px" opacity={0.7}>{m.meta}</Box>
            </chakra.button>
          ))}
        </Grid>
      ))}
    </Grid>
  )

  const box = { minH: '9', py: '1.5', minW: narrow ? '0' : '112px', display: 'flex', alignItems: 'center', px: narrow ? '2' : '3', borderWidth: '1px', borderColor: 'border.subtle', borderRadius: 'lg', fontSize: narrow ? '12px' : '13px', whiteSpace: 'nowrap', flex: narrow ? '1' : undefined } as const

  return (
    <Grid gridTemplateColumns={narrow ? 'minmax(0, 1fr)' : '132px minmax(0, 1fr)'} minW="0">
      {sidebar}
      <Grid minW="0" gridTemplateRows="auto minmax(0, 1fr) auto">
        {toolbar}
        {view === 'monthly' ? (
          <Grid ref={grid} onKeyDown={onGridKey} gridTemplateColumns={`repeat(${panelCount}, minmax(0, 1fr))`} minW="0">
            {Array.from({ length: panelCount }, (_, k) => renderPanel(k))}
          </Grid>
        ) : yearly}
        <Flex align="center" gap="2" px={narrow ? '3' : '5'} py="2" borderTopWidth="1px" borderColor="border.subtle" wrap="wrap" position="sticky" bottom="0" bg="bg.panel" zIndex="1">
          <Box {...srOnly} data-testid="picker-summary" role="status" aria-live="polite" aria-atomic>{`${startText} – ${endText}`}</Box>
          <Box {...box} data-testid="picker-start" aria-label={t('datepicker.startDate')} role="group">{startText}</Box>
          <Box as="span" color="fg.muted" aria-hidden>–</Box>
          <Box {...box} data-testid="picker-end" aria-label={t('datepicker.endDate')} role="group">{endText}</Box>
          <Flex ml="auto" gap="2">
            <chakra.button type="button" h="9" px="3.5" borderWidth="1px" borderColor="border.subtle" bg="bg.panel" borderRadius="lg" fontSize="13px" fontWeight="medium" cursor="pointer" _hover={{ bg: 'bg.subtle' }} _focusVisible={focusRing} onClick={onCancel}>{t('datepicker.cancel')}</chakra.button>
            <chakra.button type="button" h="9" px="4" borderRadius="lg" fontSize="13px" fontWeight="medium" bg="accent.solid" color="accent.contrast" cursor="pointer" disabled={!complete} _disabled={{ opacity: 0.45, cursor: 'not-allowed' }} _focusVisible={focusRing} onClick={() => effective && onApply(effective)}>{t('datepicker.apply')}</chakra.button>
          </Flex>
        </Flex>
      </Grid>
    </Grid>
  )
}
