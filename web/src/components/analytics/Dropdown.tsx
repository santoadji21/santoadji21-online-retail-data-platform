import { Box, chakra, Flex, Text } from '@chakra-ui/react'
import { useEffect, useId, useRef, useState } from 'react'

export interface DropdownOption {
  value: string
  label: string
  /** Opsi tampil tetapi tidak bisa dipilih (aria-disabled), dilewati navigasi papan ketik. */
  disabled?: boolean
}

interface Props {
  testId: string
  label: string
  value: string
  options: readonly DropdownOption[]
  onChange: (value: string) => void
  /** Lebar minimum pemicu; panel mengikuti pemicu (minimal sama lebar). */
  minW?: string
}

const ring = { outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '2px' } as const
const ease = 'cubic-bezier(0.16, 1, 0.3, 1)'

function Chevron({ open }: { open: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }}>
      <path d="m3.5 5.25 3.5 3.5 3.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="m3 7.25 2.75 2.75L11 4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * Dropdown pilihan tunggal (pengganti <select> bawaan browser): pemicu bergaya token, panel listbox
 * dengan penanda centang, navigasi papan ketik (panah, Home/End, Enter/Spasi, Esc, ketik huruf awal).
 * Pola ARIA: tombol `aria-haspopup="listbox"` + `role="listbox"` dengan `aria-activedescendant`.
 */
export function Dropdown({ testId, label, value, options, onChange, minW = '168px' }: Props) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const uid = useId()
  const labelId = `${uid}-label`
  const listId = `${uid}-list`
  const selectedIdx = Math.max(0, options.findIndex((o) => o.value === value))
  const selected = options[selectedIdx]

  const openList = () => {
    setActive(selectedIdx)
    setOpen(true)
  }
  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) trigger.current?.focus()
  }
  const choose = (i: number) => {
    const o = options[i]
    if (!o || o.disabled) return
    onChange(o.value)
    close(true)
  }
  // Langkah panah melewati opsi nonaktif; tetap di tempat bila tidak ada lagi.
  const step = (from: number, dir: 1 | -1) => {
    for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (!options[i].disabled) return i
    return from
  }
  const edge = (dir: 1 | -1) => {
    const idx = dir === 1 ? options.length : -1
    return step(idx, dir === 1 ? -1 : 1)
  }

  useEffect(() => {
    if (!open) return
    list.current?.focus()
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  useEffect(() => {
    if (!open) return
    document.getElementById(`${uid}-opt-${active}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [open, active, uid])

  const onTriggerKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      openList()
    }
  }
  const onListKey = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        setActive((a) => step(a, 1))
        break
      case 'ArrowUp':
        e.preventDefault()
        setActive((a) => step(a, -1))
        break
      case 'Home':
        e.preventDefault()
        setActive(edge(-1))
        break
      case 'End':
        e.preventDefault()
        setActive(edge(1))
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        choose(active)
        break
      case 'Escape':
        e.preventDefault()
        close(true)
        break
      case 'Tab':
        setOpen(false)
        break
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
          const k = e.key.toLowerCase()
          const next = options.findIndex((o, i) => i > active && !o.disabled && o.label.toLowerCase().startsWith(k))
          const any = next >= 0 ? next : options.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(k))
          if (any >= 0) setActive(any)
        }
    }
  }

  return (
    <Flex ref={root} direction="column" gap="1" minW="0" position="relative">
      <Text id={labelId} fontSize="xs" color="fg.muted">{label}</Text>
      <chakra.button
        ref={trigger}
        type="button"
        data-testid={testId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-labelledby={`${labelId} ${uid}-value`}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={onTriggerKey}
        display="flex"
        alignItems="center"
        justifyContent="space-between"
        gap="3"
        minW={minW}
        maxW="100%"
        h="9"
        px="3"
        bg="bg.panel"
        borderWidth="1px"
        borderColor="grid.line"
        borderRadius="chip"
        color="fg.default"
        fontSize="sm"
        fontWeight="medium"
        textAlign="left"
        cursor="pointer"
        transitionProperty="background-color, border-color, transform"
        transitionDuration="faster"
        transitionTimingFunction={ease}
        _hover={{ borderColor: 'accent.solid', bg: 'accent.subtle' }}
        _expanded={{ borderColor: 'accent.solid', bg: 'accent.subtle' }}
        _focusVisible={ring}
        _active={{ transform: 'translateY(1px)' }}
        _motionReduce={{ transition: 'none', _active: { transform: 'none' } }}
      >
        <Box as="span" id={`${uid}-value`} minW="0" overflow="hidden" textOverflow="ellipsis" whiteSpace="nowrap">{selected?.label ?? ''}</Box>
        <Box as="span" display="inline-flex" color="fg.muted" flexShrink={0}><Chevron open={open} /></Box>
      </chakra.button>
      {open && (
        <chakra.ul
          ref={list}
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={labelId}
          aria-activedescendant={`${uid}-opt-${active}`}
          onKeyDown={onListKey}
          position="absolute"
          zIndex="dropdown"
          top="100%"
          left="0"
          minW="100%"
          w="max-content"
          maxW="min(calc(100vw - 32px), 340px)"
          maxH="260px"
          overflowY="auto"
          m="0"
          mt="1.5"
          p="1.5"
          listStyleType="none"
          bg="bg.panel"
          borderWidth="1px"
          borderColor="grid.line"
          borderRadius="card"
          boxShadow="pop"
          outline="none"
          animationName="fade-in, slide-from-top"
          animationDuration="fast"
          animationTimingFunction={ease}
          css={{ '--slide-from-top-distance': '4px' }}
          _motionReduce={{ animation: 'none' }}
        >
          {options.map((o, i) => {
            const isSel = o.value === value
            return (
              <chakra.li
                key={o.value}
                id={`${uid}-opt-${i}`}
                role="option"
                aria-selected={isSel}
                aria-disabled={o.disabled || undefined}
                data-value={o.value}
                data-active={i === active ? '' : undefined}
                onMouseEnter={() => !o.disabled && setActive(i)}
                onClick={() => choose(i)}
                display="flex"
                alignItems="center"
                justifyContent="space-between"
                gap="3"
                minH="9"
                px="2.5"
                borderRadius="chip"
                fontSize="sm"
                fontWeight={isSel ? 'semibold' : 'normal'}
                color={o.disabled ? 'fg.muted' : 'fg.default'}
                opacity={o.disabled ? 0.45 : 1}
                textDecoration={o.disabled ? 'line-through' : 'none'}
                whiteSpace="nowrap"
                cursor={o.disabled ? 'not-allowed' : 'pointer'}
                bg={i === active ? 'bg.subtle' : isSel ? 'accent.subtle' : 'transparent'}
              >
                <span>{o.label}</span>
                <Box as="span" display="inline-flex" color="accent.fg" opacity={isSel ? 1 : 0}><CheckIcon /></Box>
              </chakra.li>
            )
          })}
        </chakra.ul>
      )}
    </Flex>
  )
}
