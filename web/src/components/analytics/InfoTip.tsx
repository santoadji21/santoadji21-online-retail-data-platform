import { Box, chakra } from '@chakra-ui/react'
import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useT } from '../../i18n'

interface Props {
  /** Teks bantuan. Selalu ada di DOM (disembunyikan secara visual saat tertutup) agar terbaca pembaca layar. */
  children: ReactNode
  testId?: string
  /** Nama tombol untuk pembaca layar; bawaan "Penjelasan". */
  label?: string
  align?: 'left' | 'right'
}

const ring = { outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '2px' } as const

function InfoGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 7.25v3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8" cy="5" r="0.9" fill="currentColor" />
    </svg>
  )
}

/** Ikon info: buka dengan klik, fokus papan ketik, atau arahkan kursor; Esc dan klik di luar menutup. */
export function InfoTip({ children, testId, label, align = 'left' }: Props) {
  const t = useT()
  const [pinned, setPinned] = useState(false)
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)
  const root = useRef<HTMLSpanElement>(null)
  const tipId = useId()
  const show = pinned || hover || focus

  useEffect(() => {
    if (!pinned) return
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setPinned(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [pinned])

  return (
    <chakra.span
      ref={root}
      position="relative"
      display="inline-flex"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onKeyDown={(e: React.KeyboardEvent) => {
        if (e.key === 'Escape') {
          setPinned(false)
          setHover(false)
        }
      }}
    >
      <chakra.button
        type="button"
        aria-label={label ?? t('analytics.info')}
        aria-expanded={show}
        aria-describedby={tipId}
        onClick={() => setPinned((v) => !v)}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        display="inline-flex"
        alignItems="center"
        justifyContent="center"
        w="6"
        h="6"
        borderRadius="full"
        bg="transparent"
        color="fg.muted"
        cursor="pointer"
        transitionProperty="background-color, color"
        transitionDuration="faster"
        _hover={{ bg: 'accent.subtle', color: 'accent.fg' }}
        _expanded={{ bg: 'accent.subtle', color: 'accent.fg' }}
        _focusVisible={ring}
        _motionReduce={{ transition: 'none' }}
      >
        <InfoGlyph />
      </chakra.button>
      <Box
        as="span"
        id={tipId}
        role="tooltip"
        data-testid={testId}
        data-open={show ? '' : undefined}
        position="absolute"
        zIndex="dropdown"
        top="100%"
        mt="2"
        w="max-content"
        maxW="min(calc(100vw - 48px), 320px)"
        px="3"
        py="2.5"
        bg="bg.panel"
        borderWidth="1px"
        borderColor="border.subtle"
        borderRadius="card"
        boxShadow="pop"
        fontSize="13px"
        lineHeight="1.45"
        fontWeight="normal"
        color="fg.default"
        textAlign="left"
        style={align === 'right' ? { right: 0 } : { left: 0 }}
        visibility={show ? 'visible' : 'hidden'}
        opacity={show ? 1 : 0}
        pointerEvents={show ? 'auto' : 'none'}
        transitionProperty="opacity"
        transitionDuration="faster"
        _motionReduce={{ transition: 'none' }}
      >
        {children}
      </Box>
    </chakra.span>
  )
}
