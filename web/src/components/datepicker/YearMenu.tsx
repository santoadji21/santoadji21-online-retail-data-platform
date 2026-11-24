import { Box, chakra, Flex } from '@chakra-ui/react'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'

export interface YearMenuItem {
  value: number
  label: string
}

interface Props {
  items: YearMenuItem[]
  value: number
  onChange: (value: number) => void
  label: string
  description: string
}

const ring = { outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' } as const
const ease = 'cubic-bezier(0.16, 1, 0.3, 1)'

function Chevron() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
      <path d="m2 3.5 3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * Menu pilihan tahun (listbox kustom, pola "select-only combobox"): menggantikan <select> bawaan
 * supaya tampil dengan token tema. Panah/Home/End bergerak, Enter/Spasi memilih, Esc menutup menu
 * saja (popover di bawahnya tetap terbuka), Tab menutup.
 */
export function YearMenu({ items, value, onChange, label, description }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const listId = useId()
  const current = items.find((i) => i.value === value) ?? items[0]

  const optionEls = () => Array.from(root.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])
  const focusOption = (i: number) => {
    const els = optionEls()
    els[Math.max(0, Math.min(i, els.length - 1))]?.focus()
  }
  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) trigger.current?.focus()
  }
  const choose = (v: number) => {
    onChange(v)
    close(true)
  }

  // Fokus ke opsi terpilih saat menu terbuka.
  useEffect(() => {
    if (!open) return
    focusOption(Math.max(0, items.findIndex((i) => i.value === value)))
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    // Escape ditangkap di window (fase capture) supaya mendahului penutup popover; hanya menu yang menutup.
    const onEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onEsc, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onEsc, true)
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const onTriggerKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
    }
  }
  const onListKey = (e: KeyboardEvent) => {
    const els = optionEls()
    const i = els.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      focusOption(i + 1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      focusOption(i - 1)
    } else if (e.key === 'Home') {
      e.preventDefault()
      focusOption(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      focusOption(els.length - 1)
    } else if (e.key === 'Tab') {
      close(false)
    }
  }

  return (
    <Box ref={root} position="relative">
      <chakra.button
        ref={trigger}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={label}
        aria-description={description}
        title={description}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onTriggerKey}
        display="flex"
        alignItems="center"
        gap="2"
        h="36px"
        px="3"
        borderWidth="1px"
        borderColor="border.subtle"
        borderRadius="lg"
        bg="bg.panel"
        color="fg.default"
        fontSize="13px"
        fontWeight="medium"
        cursor="pointer"
        transitionProperty="background-color"
        transitionDuration="faster"
        transitionTimingFunction={ease}
        _hover={{ bg: 'bg.subtle' }}
        _expanded={{ bg: 'bg.subtle' }}
        _focusVisible={ring}
        _motionReduce={{ transition: 'none' }}
      >
        <span>{current?.label}</span>
        <Chevron />
      </chakra.button>
      {open && (
        <Flex
          id={listId}
          role="listbox"
          aria-label={label}
          direction="column"
          gap="0.5"
          p="1"
          position="absolute"
          zIndex="dropdown"
          top="100%"
          left="0"
          mt="1"
          minW="100%"
          bg="bg.panel"
          borderWidth="1px"
          borderColor="border.subtle"
          borderRadius="card"
          boxShadow="pop"
          animationName="fade-in, slide-from-top"
          animationDuration="fast"
          animationTimingFunction={ease}
          css={{ '--slide-from-top-distance': '4px' }}
          _motionReduce={{ animation: 'none' }}
          onKeyDown={onListKey}
        >
          {items.map((it) => {
            const on = it.value === value
            return (
              <Flex
                key={it.value}
                role="option"
                aria-selected={on}
                tabIndex={-1}
                align="center"
                minH="9"
                px="2.5"
                borderRadius="chip"
                fontSize="13px"
                whiteSpace="nowrap"
                cursor="pointer"
                fontWeight={on ? 'semibold' : 'normal'}
                bg={on ? 'accent.subtle' : 'transparent'}
                color="fg.default"
                _hover={{ bg: on ? 'accent.subtle' : 'bg.subtle' }}
                _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '-2px' }}
                onClick={() => choose(it.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    choose(it.value)
                  }
                }}
              >
                {it.label}
              </Flex>
            )
          })}
        </Flex>
      )}
    </Box>
  )
}
