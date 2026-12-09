import { Box, chakra, Flex, Text } from '@chakra-ui/react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useT } from '../../i18n'
import { Flag } from '../Flag'

interface Props {
  options: readonly string[]
  selected: readonly string[]
  onChange: (next: string[]) => void
}

// Lebar panel: 320 px, tidak pernah melewati layar sempit (16 px tepi kiri-kanan).
export const PANEL_WIDTH = 'min(calc(100vw - 32px), 320px)'
const EDGE = 16

// Ring fokus dipakai bersama; muncul seketika (tidak ada transisi outline).
const ring = { outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '2px' } as const
const ease = 'cubic-bezier(0.16, 1, 0.3, 1)'

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="M2.5 6.25 5 8.5l4.5-5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Menu negara: pencarian, kotak centang dengan bendera, badge jumlah terpilih atau "Semua". */
export function CountryMenu({ options, selected, onChange }: Props) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [shift, setShift] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  // Panel berjangkar di kiri pemicu; digeser ke kiri bila tepi kanannya akan keluar layar. Dihitung
  // sebelum panel dirender, supaya autoFocus kolom cari tidak menggulir halaman ke samping.
  const toggleOpen = () => {
    if (!open && root.current) {
      const left = root.current.getBoundingClientRect().left
      const width = Math.min(window.innerWidth - 2 * EDGE, 320) // sama dengan PANEL_WIDTH
      const overflow = left + width - (window.innerWidth - EDGE)
      setShift(overflow > 0 ? -Math.min(overflow, Math.max(0, left - EDGE)) : 0)
    }
    setOpen((v) => !v)
  }

  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // Pembandingan tanpa peduli huruf besar/kecil (URL bisa berisi "france"); ejaan opsi tetap kanonik.
  const lc = (c: string) => c.toLowerCase()
  const selectedKeys = useMemo(() => new Set(selected.map(lc)), [selected])
  // Pilihan yang tidak ada di opsi tetap tampil supaya tidak hilang diam-diam.
  const all = useMemo(() => {
    const seen = new Set(options.map(lc))
    const extra: string[] = []
    for (const c of selected) {
      if (!seen.has(lc(c))) {
        seen.add(lc(c))
        extra.push(c)
      }
    }
    return [...options, ...extra]
  }, [options, selected])
  const q = query.trim().toLowerCase()
  const shown = q ? all.filter((c) => lc(c).includes(q)) : all

  const toggle = (c: string) => onChange(selectedKeys.has(lc(c)) ? selected.filter((x) => lc(x) !== lc(c)) : [...selected, c])

  return (
    <Box ref={root} position="relative">
      <chakra.button
        ref={trigger}
        type="button"
        display="flex"
        alignItems="center"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggleOpen}
        gap="2"
        px="3"
        h="9"
        bg="bg.panel"
        borderRadius="chip"
        boxShadow="soft"
        fontSize="13px"
        cursor="pointer"
        transitionProperty="background-color, transform"
        transitionDuration="faster"
        transitionTimingFunction={ease}
        _hover={{ bg: 'bg.subtle' }}
        _expanded={{ bg: 'bg.subtle' }}
        _focusVisible={ring}
        _active={{ transform: 'translateY(1px)' }}
        _motionReduce={{ transition: 'none', _active: { transform: 'none' } }}
      >
        <span>{t('filters.countries')}</span>
        <Box as="span" px="2" borderRadius="pill" bg="accent.subtle" color="accent.fg" fontSize="xs" fontWeight="semibold" fontVariantNumeric="tabular-nums">
          {selected.length === 0 ? t('filters.countriesAll') : selected.length}
        </Box>
      </chakra.button>
      {open && (
        <Flex
          id={panelId}
          data-testid="country-panel"
          direction="column"
          position="absolute"
          zIndex="dropdown"
          top="100%"
          mt="2"
          style={{ left: shift, width: PANEL_WIDTH }}
          bg="bg.panel"
          borderWidth="1px"
          borderColor="border.subtle"
          borderRadius="card"
          boxShadow="pop"
          overflow="hidden"
          animationName="fade-in, slide-from-top"
          animationDuration="fast"
          animationTimingFunction={ease}
          css={{ '--slide-from-top-distance': '4px' }}
          _motionReduce={{ animation: 'none' }}
        >
          {/* Kepala: kolom cari terisi dengan ikon di depan; radius 12 di dalam padding 12 -> sudut panel 24. */}
          <Box p="3" borderBottomWidth="1px" borderColor="border.subtle">
            <Box position="relative">
              <Box position="absolute" left="3" top="50%" transform="translateY(-50%)" color="fg.muted" display="flex" pointerEvents="none">
                <SearchIcon />
              </Box>
              <chakra.input
                type="text"
                placeholder={t('filters.countrySearch')}
                aria-label={t('filters.countrySearchLabel')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus
                w="full"
                h="10"
                pl="9"
                pr="3"
                fontSize="sm"
                color="fg.default"
                bg="bg.subtle"
                borderWidth="1px"
                borderColor="transparent"
                borderRadius="chip"
                outline="2px solid transparent"
                outlineOffset="-2px"
                _placeholder={{ color: 'fg.muted' }}
                _hover={{ borderColor: 'border.subtle' }}
                _focusVisible={{ outlineColor: 'accent.solid' }}
              />
            </Box>
          </Box>

          <Flex role="group" direction="column" gap="1" aria-label={t('filters.countryList')} maxH="min(288px, 45vh)" overflowY="auto" overscrollBehavior="contain" p="1.5">
            {shown.length === 0 ? (
              <Flex direction="column" align="center" gap="2" py="8" px="4" color="fg.muted" textAlign="center">
                <SearchIcon />
                <Text fontSize="sm" color="fg.muted">{t('filters.countryNone')}</Text>
              </Flex>
            ) : (
              shown.map((c) => {
                const on = selectedKeys.has(lc(c))
                return (
                  <Flex
                    as="label"
                    key={c}
                    data-selected={on ? '' : undefined}
                    align="center"
                    gap="3"
                    minH={{ base: '11', md: '10' }}
                    px="2.5"
                    fontSize="sm"
                    color="fg.default"
                    fontWeight={on ? 'semibold' : 'normal'}
                    cursor="pointer"
                    borderRadius="chip"
                    bg={on ? 'accent.subtle' : 'transparent'}
                    transitionProperty="background-color"
                    transitionDuration="faster"
                    _hover={{ bg: on ? 'accent.subtle' : 'bg.subtle' }}
                    _active={{ bg: on ? 'accent.subtle' : 'border.subtle', '& [data-box]': { transform: 'scale(0.9)' } }}
                    css={{ '&:has(input:focus-visible)': { outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '-2px' } }}
                    _motionReduce={{ transition: 'none' }}
                  >
                    {/* Kotak centang asli tetap <input type="checkbox">; tampilannya digambar ulang di atasnya. */}
                    <Box as="span" data-box="" position="relative" display="inline-flex" flexShrink={0} w="18px" h="18px" transitionProperty="transform" transitionDuration="faster" _motionReduce={{ transition: 'none' }}>
                      <chakra.input
                        type="checkbox"
                        checked={on}
                        onChange={() => toggle(c)}
                        appearance="none"
                        m="0"
                        w="18px"
                        h="18px"
                        cursor="pointer"
                        borderWidth="1.5px"
                        borderColor="fg.muted"
                        borderRadius="5px"
                        bg="bg.panel"
                        outline="none"
                        transitionProperty="background-color"
                        transitionDuration="faster"
                        _checked={{ bg: 'accent.solid', borderColor: 'accent.solid' }}
                        _motionReduce={{ transition: 'none' }}
                      />
                      <Box
                        as="span"
                        position="absolute"
                        inset="0"
                        display="flex"
                        alignItems="center"
                        justifyContent="center"
                        color="accent.contrast"
                        pointerEvents="none"
                        opacity={on ? 1 : 0}
                        transform={on ? 'scale(1)' : 'scale(0.6)'}
                        transitionProperty="opacity, transform"
                        transitionDuration="faster"
                        transitionTimingFunction={ease}
                        _motionReduce={{ transition: 'none' }}
                      >
                        <CheckIcon />
                      </Box>
                    </Box>
                    <Box as="span" display="inline-flex" alignItems="center" justifyContent="center" flexShrink={0} w="7" h="5" borderRadius="4px" bg="bg.subtle" overflow="hidden">
                      <Flag country={c} size={18} />
                    </Box>
                    <Box as="span" minW="0" overflow="hidden" textOverflow="ellipsis" whiteSpace="nowrap">{c}</Box>
                  </Flex>
                )
              })
            )}
          </Flex>

          <Flex align="center" gap="2" px="3" py="2.5" borderTopWidth="1px" borderColor="border.subtle">
            <Text aria-live="polite" fontSize="13px" color="fg.muted" mr="auto" fontVariantNumeric="tabular-nums" whiteSpace="nowrap">
              {selected.length === 0 ? t('filters.countriesAllFooter') : t.n('filters.countriesSelected', selected.length)}
            </Text>
            {selected.length > 0 && (
              <chakra.button
                type="button"
                onClick={() => onChange([])}
                h="9"
                px="2.5"
                borderRadius="chip"
                fontSize="13px"
                fontWeight="medium"
                color="accent.fg"
                bg="transparent"
                cursor="pointer"
                whiteSpace="nowrap"
                transitionProperty="background-color"
                transitionDuration="faster"
                _hover={{ bg: 'accent.subtle' }}
                _focusVisible={ring}
                _active={{ transform: 'translateY(1px)' }}
                _motionReduce={{ transition: 'none', _active: { transform: 'none' } }}
              >
                {t('filters.clearSelection')}
              </chakra.button>
            )}
            <chakra.button
              type="button"
              onClick={() => close(true)}
              h="9"
              px="4"
              borderRadius="chip"
              bg="accent.solid"
              color="accent.contrast"
              fontSize="13px"
              fontWeight="semibold"
              cursor="pointer"
              whiteSpace="nowrap"
              transitionProperty="background-color"
              transitionDuration="faster"
              _hover={{ bg: 'accent.fg' }}
              _focusVisible={ring}
              _active={{ transform: 'translateY(1px)' }}
              _motionReduce={{ transition: 'none', _active: { transform: 'none' } }}
            >
              {t('filters.done')}
            </chakra.button>
          </Flex>
        </Flex>
      )}
    </Box>
  )
}
