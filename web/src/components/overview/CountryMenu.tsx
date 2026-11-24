import { Box, chakra, Flex, Input, Text } from '@chakra-ui/react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useT } from '../../i18n'
import { Flag } from '../Flag'

interface Props {
  options: readonly string[]
  selected: readonly string[]
  onChange: (next: string[]) => void
}

/** Menu negara: pencarian, kotak centang dengan bendera, badge jumlah terpilih atau "Semua". */
export function CountryMenu({ options, selected, onChange }: Props) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panelId = useId()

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
        onClick={() => setOpen((v) => !v)}
        gap="2"
        px="3"
        h="9"
        bg="bg.panel"
        borderRadius="chip"
        boxShadow="soft"
        fontSize="13px"
        cursor="pointer"
      >
        <span>{t('filters.countries')}</span>
        <Box as="span" px="2" borderRadius="pill" bg="accent.subtle" color="accent.fg" fontSize="xs" fontWeight="semibold">
          {selected.length === 0 ? t('filters.countriesAll') : selected.length}
        </Box>
      </chakra.button>
      {open && (
        <Box id={panelId} position="absolute" zIndex="dropdown" mt="2" w="64" p="3" bg="bg.panel" borderRadius="chip" boxShadow="pop">
          <Input size="sm" placeholder={t('filters.countrySearch')} aria-label={t('filters.countrySearchLabel')} value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
          <Box role="group" aria-label={t('filters.countryList')} mt="2" maxH="56" overflowY="auto">
            {shown.length === 0 ? (
              <Text fontSize="sm" color="fg.muted" py="2">{t('filters.countryNone')}</Text>
            ) : (
              shown.map((c) => (
                <Flex as="label" key={c} align="center" gap="2" py="1" px="1" fontSize="sm" cursor="pointer" borderRadius="chip" _hover={{ bg: 'bg.subtle' }}>
                  <input type="checkbox" checked={selectedKeys.has(lc(c))} onChange={() => toggle(c)} />
                  <Flag country={c} />
                  <span>{c}</span>
                </Flex>
              ))
            )}
          </Box>
          <Flex justify="flex-end" mt="2">
            <chakra.button type="button" onClick={() => close(true)} px="3" py="1" borderRadius="pill" bg="accent.subtle" color="accent.fg" fontSize="sm" fontWeight="medium">
              {t('filters.done')}
            </chakra.button>
          </Flex>
        </Box>
      )}
    </Box>
  )
}
