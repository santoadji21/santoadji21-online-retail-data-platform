import { Box, chakra, Flex, Text } from '@chakra-ui/react'
import { useEffect, useId, useRef, useState } from 'react'
import { useT } from '../../i18n'
import { colorVar } from '../../lib/tokenVar'
import { RFM_SEGMENTS, segmentLabel } from '../../lib/rfm'

interface Props {
  active: ReadonlySet<string>
  onToggle: (name: string) => void
  /** Sisi tempat panel menempel pada pemicu; `right` untuk pemicu di tepi kanan kartu. */
  align?: 'left' | 'right'
}

const WIDTH = 328
const PANEL_WIDTH = `min(calc(100vw - 32px), ${WIDTH}px)`
const EDGE = 16
const ring = { outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '2px' } as const
const ease = 'cubic-bezier(0.16, 1, 0.3, 1)'

function CheckIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="M2.5 6.25 5 8.5l4.5-5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Menu segmen RFM: titik warna, kotak centang, "Selesai". Hanya mengubah state lokal; tanpa permintaan jaringan. */
export function RfmMenu({ active, onToggle, align = 'left' }: Props) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [shift, setShift] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const total = RFM_SEGMENTS.length
  const count = RFM_SEGMENTS.filter((s) => active.has(s.name)).length

  const toggleOpen = () => {
    if (!open && root.current) {
      const left = root.current.getBoundingClientRect().left
      const width = Math.min(window.innerWidth - 2 * EDGE, WIDTH)
      const overflow = left + width - (window.innerWidth - EDGE)
      setShift(overflow > 0 ? -Math.min(overflow, Math.max(0, left - EDGE)) : 0)
    }
    setOpen((v) => !v)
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
        bg="bg.subtle"
        borderWidth="1px"
        borderColor="border.subtle"
        borderRadius="chip"
        fontSize="13px"
        cursor="pointer"
        transitionProperty="background-color, transform"
        transitionDuration="faster"
        transitionTimingFunction={ease}
        _hover={{ bg: 'accent.subtle' }}
        _expanded={{ bg: 'accent.subtle' }}
        _focusVisible={ring}
        _active={{ transform: 'translateY(1px)' }}
        _motionReduce={{ transition: 'none', _active: { transform: 'none' } }}
      >
        <span>{t('filters.rfmCaption')}</span>
        <Box as="span" px="2" borderRadius="pill" bg="accent.subtle" color="accent.fg" fontSize="xs" fontWeight="semibold" fontVariantNumeric="tabular-nums">
          {count === total ? t('filters.countriesAll') : t('filters.rfmCount', { count, total })}
        </Box>
      </chakra.button>
      {open && (
        <Flex
          id={panelId}
          data-testid="rfm-panel"
          direction="column"
          position="absolute"
          zIndex="dropdown"
          top="100%"
          mt="2"
          style={align === 'right' ? { right: 0, width: PANEL_WIDTH } : { left: shift, width: PANEL_WIDTH }}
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
          <Flex role="group" aria-label={t('filters.rfmGroup')} direction="column" gap="1" p="2">
            {RFM_SEGMENTS.map((s) => {
              const on = active.has(s.name)
              return (
                <Flex
                  as="label"
                  key={s.name}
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
                  css={{ '&:has(input:focus-visible)': { outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '-2px' } }}
                  _motionReduce={{ transition: 'none' }}
                >
                  <Box as="span" position="relative" display="inline-flex" flexShrink={0} w="18px" h="18px">
                    <chakra.input
                      type="checkbox"
                      checked={on}
                      onChange={() => onToggle(s.name)}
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
                    <Box as="span" position="absolute" inset="0" display="flex" alignItems="center" justifyContent="center" color="accent.contrast" pointerEvents="none" opacity={on ? 1 : 0}>
                      <CheckIcon />
                    </Box>
                  </Box>
                  <Box as="span" data-testid="rfm-dot" flexShrink={0} w="2.5" h="2.5" borderRadius="full" style={{ background: colorVar(s.token) }} />
                  <Box as="span" minW="0" overflow="hidden" textOverflow="ellipsis" whiteSpace="nowrap">{segmentLabel(t, s.name)}</Box>
                </Flex>
              )
            })}
          </Flex>
          <Flex align="center" gap="2" px="3" py="2.5" borderTopWidth="1px" borderColor="border.subtle">
            <Text aria-live="polite" fontSize="13px" color="fg.muted" mr="auto" fontVariantNumeric="tabular-nums" whiteSpace="nowrap">
              {count === total ? t('filters.rfmAllFooter') : t('filters.rfmCount', { count, total })}
            </Text>
            {count > 0 && (
              <chakra.button
                type="button"
                data-testid="rfm-clear"
                onClick={() => RFM_SEGMENTS.forEach((s) => active.has(s.name) && onToggle(s.name))}
                h="9"
                px="3"
                borderRadius="chip"
                bg="transparent"
                color="accent.fg"
                fontSize="13px"
                fontWeight="semibold"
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
              onClick={() => { setOpen(false); trigger.current?.focus() }}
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
