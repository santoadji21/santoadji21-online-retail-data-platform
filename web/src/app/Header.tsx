import { Box, Flex, Text, chakra } from '@chakra-ui/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { LANGS, getLang, t as translate, useLangStore, useT, type Lang, type MessageKey } from '../i18n'
import { PartialBadge } from '../components/PartialBadge'
import { usePipelineRunsQuery } from '../gql/hooks'
import { RUNS_FETCH_ROWS, groupRuns } from '../lib/pipeline'
import { serializeFilters } from '../lib/url'
import { useFiltersStore } from '../state/filters'
import { useColorModeStore } from '../state/colorMode'

// Hanya halaman yang sudah ada; halaman irisan berikutnya menyusul.
const NAV_ITEMS: { to: string; label: MessageKey; end: boolean; plain?: boolean }[] = [
  { to: '/', label: 'layout.navOverview', end: true },
  { to: '/analytics', label: 'layout.navAnalytics', end: false },
  { to: '/countries', label: 'layout.navCountries', end: false },
  { to: '/pipeline', label: 'layout.navPipeline', end: false },
  // Dokumentasi tidak memakai filter, jadi tautannya tanpa query string.
  { to: '/docs', label: 'layout.navDocs', end: false, plain: true },
]

export interface HeaderProps {
  /** Rentang data; bila kosong tidak ditampilkan (tidak ada angka karangan). */
  dataFrom?: string
  dataTo?: string
  isPartial?: boolean
}

type Tone = 'ok' | 'bad' | 'busy' | 'unknown'
const TONE_COLOR: Record<Tone, string> = { ok: 'delta.up.fg', bad: 'delta.down.fg', busy: 'accent.solid', unknown: 'fg.muted' }

function usePipelineIndicator(): { tone: Tone; text: MessageKey } {
  const q = usePipelineRunsQuery({ last: RUNS_FETCH_ROWS }) // query sama dengan halaman Pipeline & DQ (cache dibagi)
  const rows = q.data?.pipelineRuns
  return useMemo(() => {
    if (q.isPending) return { tone: 'unknown', text: 'layout.statusChecking' }
    if (q.error) return { tone: 'unknown', text: 'layout.statusUnavailable' }
    if (!rows || rows.length === 0) return { tone: 'unknown', text: 'layout.statusUnavailable' }
    const status = groupRuns(rows)[0].status
    if (status === 'SUCCESS') return { tone: 'ok', text: 'layout.healthy' }
    if (status === 'RUNNING') return { tone: 'busy', text: 'layout.running' }
    return { tone: 'bad', text: 'layout.failing' }
  }, [q.isPending, q.error, rows])
}

export function Header({ dataFrom, dataTo, isPartial }: HeaderProps) {
  // Filter hidup di store; tautan membawa query string-nya supaya URL dan store tidak berpisah.
  const search = useFiltersStore((s) =>
    serializeFilters({ from: s.from, to: s.to, grain: s.grain, countries: s.countries, compareLastYear: s.compareLastYear }),
  )
  const status = usePipelineIndicator()
  const t = useT()
  return (
    <Flex as="header" px="0" py="0" align="center" gap={{ base: '3', md: '6' }} wrap="wrap">
      <Flex align="center" gap="3">
        <Flex aria-hidden w="8" h="8" borderRadius="chip" bg="accent.solid" color="bg.panel" align="center" justify="center" fontWeight="bold">
          R
        </Flex>
        <Text fontWeight="semibold" color="fg.default">Online Retail II</Text>
      </Flex>
      <Flex as="nav" aria-label={t('layout.navLabel')} gap="1" wrap="wrap">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={{ pathname: item.to, search: item.plain ? '' : search }}
            end={item.end}
            style={{ textDecoration: 'none' }}
          >
            {({ isActive }) => (
              <Box
                as="span"
                display="inline-block"
                px="4"
                py="1.5"
                borderRadius="pill"
                fontSize="sm"
                fontWeight="medium"
                bg={isActive ? 'accent.subtle' : 'transparent'}
                color={isActive ? 'accent.fg' : 'fg.muted'}
                _hover={{ bg: 'bg.subtle' }}
              >
                {t(item.label)}
              </Box>
            )}
          </NavLink>
        ))}
      </Flex>
      <Flex ml="auto" align="center" gap="3" wrap="wrap">
        {dataFrom && dataTo && (
          <Text fontSize="sm" color="fg.muted">{t('layout.dataRange', { from: dataFrom, to: dataTo })}</Text>
        )}
        {isPartial && <PartialBadge />}
        <Flex align="center" gap="2">
          <Box aria-hidden w="2" h="2" borderRadius="pill" bg={TONE_COLOR[status.tone]} />
          <Text fontSize="sm" color="fg.default">{t(status.text)}</Text>
        </Flex>
        <StatusAnnouncer textKey={status.text} />
        <LanguageToggle />
        <ColorModeToggle />
      </Flex>
    </Flex>
  )
}

/**
 * Live region tersembunyi: hanya mengumumkan PERUBAHAN status (mis. sehat -> bermasalah), bukan
 * pemuatan awal dan bukan pergantian bahasa (teks tampak yang berganti bahasa tidak ada di live region).
 */
function StatusAnnouncer({ textKey }: { textKey: MessageKey }) {
  const [message, setMessage] = useState('')
  const prev = useRef<MessageKey | null>(null)
  useEffect(() => {
    const was = prev.current
    prev.current = textKey
    if (was !== null && was !== textKey && was !== 'layout.statusChecking') setMessage(translate(getLang(), textKey))
  }, [textKey])
  return (
    <Box
      role="status"
      data-testid="status-announcer"
      style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}
    >
      {message}
    </Box>
  )
}

const LANG_LABEL: Record<Lang, { short: string; name: MessageKey }> = {
  id: { short: 'ID', name: 'layout.langIdName' },
  en: { short: 'EN', name: 'layout.langEnName' },
}

/** Kontrol segmen ID | EN; tombol asli, jadi bisa difokus dan diaktifkan dengan keyboard. */
function LanguageToggle() {
  const t = useT()
  const lang = useLangStore((s) => s.lang)
  const setLang = useLangStore((s) => s.setLang)
  return (
    <Flex role="group" aria-label={t('layout.language')} borderRadius="pill" bg="bg.subtle" p="0.5" gap="0.5">
      {LANGS.map((l) => (
        <chakra.button
          key={l}
          type="button"
          aria-pressed={lang === l}
          aria-label={t(LANG_LABEL[l].name)}
          lang={l}
          onClick={() => setLang(l)}
          px="2.5"
          py="0.5"
          borderRadius="pill"
          fontSize="xs"
          fontWeight="semibold"
          cursor="pointer"
          bg={lang === l ? 'accent.subtle' : 'transparent'}
          color={lang === l ? 'accent.fg' : 'fg.muted'}
          _hover={{ bg: lang === l ? 'accent.subtle' : 'bg.panel' }}
          _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid' }}
        >
          {LANG_LABEL[l].short}
        </chakra.button>
      ))}
    </Flex>
  )
}

/** Tombol mode gelap: tombol asli dengan aria-pressed; ikon bulan (aktif) atau matahari mengikuti mode. */
function ColorModeToggle() {
  const t = useT()
  const dark = useColorModeStore((s) => s.mode === 'dark')
  const toggle = useColorModeStore((s) => s.toggle)
  return (
    <chakra.button
      type="button"
      data-testid="color-mode-toggle"
      aria-pressed={dark}
      aria-label={t('layout.darkMode')}
      title={t('layout.darkMode')}
      onClick={toggle}
      display="inline-flex"
      alignItems="center"
      justifyContent="center"
      w="8"
      h="8"
      borderRadius="pill"
      cursor="pointer"
      bg={dark ? 'accent.subtle' : 'bg.subtle'}
      color={dark ? 'accent.fg' : 'fg.muted'}
      _hover={{ bg: 'accent.subtle' }}
      _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid' }}
    >
      <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {dark ? (
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        ) : (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        )}
      </svg>
    </chakra.button>
  )
}
