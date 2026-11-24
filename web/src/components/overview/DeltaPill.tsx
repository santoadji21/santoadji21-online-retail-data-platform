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

type Surface = 'panel' | 'subtle'

/** Latar netral berlawanan dengan permukaan tempat pil berada, supaya tetap kontras. */
function style(kind: Look['kind'], surface: Surface) {
  if (kind === 'up') return { bg: 'delta.up.bg', fg: 'delta.up.fg' }
  if (kind === 'down') return { bg: 'delta.down.bg', fg: 'delta.down.fg' }
  return { bg: surface === 'panel' ? 'bg.subtle' : 'bg.panel', fg: 'fg.muted' }
}

/** Pil perubahan YoY: satu implementasi untuk kartu KPI dan daftar negara. */
export function DeltaPill({ value, unavailableLabel = 'tidak tersedia dibanding tahun lalu', surface = 'panel' }: { value: number | null; unavailableLabel?: string; surface?: Surface }) {
  const l = look(value, unavailableLabel)
  const st = style(l.kind, surface)
  return (
    <Box
      as="span"
      role="img"
      aria-label={l.label}
      data-delta={l.kind}
      data-surface={surface}
      px="2"
      py="0.5"
      borderRadius="pill"
      fontSize="xs"
      fontWeight="semibold"
      whiteSpace="nowrap"
      bg={st.bg}
      color={st.fg}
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
