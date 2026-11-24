import { Box, Flex, Input, Text } from '@chakra-ui/react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Flag } from '../Flag'

interface Props {
  options: readonly string[]
  selected: readonly string[]
  onChange: (next: string[]) => void
}

/** Menu negara: pencarian, kotak centang dengan bendera, badge jumlah terpilih atau "Semua". */
export function CountryMenu({ options, selected, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // Pilihan yang tidak ada di opsi tetap tampil supaya tidak hilang diam-diam.
  const all = useMemo(() => {
    const seen = new Set(options)
    return [...options, ...selected.filter((c) => !seen.has(c))]
  }, [options, selected])
  const q = query.trim().toLowerCase()
  const shown = q ? all.filter((c) => c.toLowerCase().includes(q)) : all

  const toggle = (c: string) => onChange(selected.includes(c) ? selected.filter((x) => x !== c) : [...selected, c])

  return (
    <Box ref={root} position="relative">
      <Flex
        as="button"
        // @ts-expect-error atribut tombol native pada Flex
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
        align="center"
        gap="2"
        px="3"
        h="9"
        bg="bg.panel"
        borderRadius="chip"
        boxShadow="card"
        fontSize="sm"
        cursor="pointer"
      >
        <span>Negara</span>
        <Box as="span" px="2" borderRadius="pill" bg="accent.subtle" color="accent.fg" fontSize="xs" fontWeight="semibold">
          {selected.length === 0 ? 'Semua' : selected.length}
        </Box>
      </Flex>
      {open && (
        <Box id={panelId} position="absolute" zIndex="dropdown" mt="2" w="64" p="3" bg="bg.panel" borderRadius="chip" boxShadow="pop">
          <Input size="sm" placeholder="Cari negara…" aria-label="Cari negara" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
          <Box role="group" aria-label="Daftar negara" mt="2" maxH="56" overflowY="auto">
            {shown.length === 0 ? (
              <Text fontSize="sm" color="fg.muted" py="2">Negara tidak ditemukan</Text>
            ) : (
              shown.map((c) => (
                <Flex as="label" key={c} align="center" gap="2" py="1" px="1" fontSize="sm" cursor="pointer" borderRadius="chip" _hover={{ bg: 'bg.subtle' }}>
                  <input type="checkbox" checked={selected.includes(c)} onChange={() => toggle(c)} />
                  <Flag country={c} />
                  <span>{c}</span>
                </Flex>
              ))
            )}
          </Box>
          <Flex justify="flex-end" mt="2">
            <Box as="button" onClick={() => setOpen(false)} px="3" py="1" borderRadius="pill" bg="accent.subtle" color="accent.fg" fontSize="sm" fontWeight="medium">
              Selesai
            </Box>
          </Flex>
        </Box>
      )}
    </Box>
  )
}
