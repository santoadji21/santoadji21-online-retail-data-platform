import { Box } from '@chakra-ui/react'

type Look = { kind: 'up' | 'down' | 'flat' | 'none'; text: string; label: string }

function look(value: number | null, unavailableLabel: string): Look {
  if (value === null || !Number.isFinite(value)) return { kind: 'none', text: '–', label: unavailableLabel }
  // Tanda ditentukan SETELAH pembulatan satu desimal, agar sama dengan yang tampil.
  const fixed = Math.abs(value).toFixed(1)
  const num = fixed.replace('.', ',')
  if (Number(fixed) === 0) return { kind: 'flat', text: `${num}%`, label: 'tidak berubah dibanding tahun lalu' }
  const up = value > 0
  return { kind: up ? 'up' : 'down', text: `${num}%`, label: `${up ? 'naik' : 'turun'} ${num}% dibanding tahun lalu` }
}

const STYLE = {
  up: { bg: 'delta.up.bg', fg: 'delta.up.fg' },
  down: { bg: 'delta.down.bg', fg: 'delta.down.fg' },
  flat: { bg: 'bg.subtle', fg: 'fg.muted' },
  none: { bg: 'bg.subtle', fg: 'fg.muted' },
} as const

/** Pil perubahan YoY: satu implementasi untuk kartu KPI dan daftar negara. */
export function DeltaPill({ value, unavailableLabel = 'tidak tersedia dibanding tahun lalu' }: { value: number | null; unavailableLabel?: string }) {
  const l = look(value, unavailableLabel)
  return (
    <Box
      as="span"
      role="img"
      aria-label={l.label}
      data-delta={l.kind}
      px="2"
      py="0.5"
      borderRadius="pill"
      fontSize="xs"
      fontWeight="semibold"
      whiteSpace="nowrap"
      bg={STYLE[l.kind].bg}
      color={STYLE[l.kind].fg}
    >
      {l.kind === 'up' || l.kind === 'down' ? (
        <>
          <span aria-hidden="true">{l.kind === 'up' ? '▲' : '▼'}</span> {l.text}
        </>
      ) : (
        l.text
      )}
    </Box>
  )
}
