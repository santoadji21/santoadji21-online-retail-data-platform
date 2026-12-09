import { chakra, Flex } from '@chakra-ui/react'

interface Props<T extends string> {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (v: T) => void
  testId?: string
  /** soft = pil aktif biru lembut (bawaan); solid = pil aktif biru penuh. */
  tone?: 'soft' | 'solid'
  /** panel = alas putih berbayang (di atas kanvas, bawaan); subtle = alas abu lembut (di dalam kartu). */
  track?: 'panel' | 'subtle'
}

/** Pengalih bergaya pil (satu pilihan aktif, tombol toggle dengan aria-pressed); gaya yang sama dipakai semua tab di aplikasi. */
export function Segmented<T extends string>({ label, value, options, onChange, testId, tone = 'soft', track = 'panel' }: Props<T>) {
  return (
    <Flex role="group" aria-label={label} data-testid={testId} bg={track === 'panel' ? 'bg.panel' : 'bg.subtle'} borderRadius="pill" p="1" boxShadow={track === 'panel' ? 'soft' : 'none'} maxW="full" overflowX="auto" css={{ scrollbarWidth: 'none' }}>
      {options.map((o) => {
        const on = o.value === value
        const bg = on ? (tone === 'solid' ? 'accent.solid' : 'blue.subtle') : 'transparent'
        const fg = on ? (tone === 'solid' ? 'accent.contrast' : 'blue.fg') : 'fg.muted'
        return (
          <chakra.button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            px="4"
            py="2"
            fontSize="13px"
            fontWeight={on ? 'semibold' : 'normal'}
            whiteSpace="nowrap"
            borderRadius="pill"
            bg={bg}
            color={fg}
            cursor="pointer"
            transitionProperty="background-color"
            transitionDuration="faster"
            _hover={{ bg: on ? bg : 'bg.muted' }}
            _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' }}
            _motionReduce={{ transition: 'none' }}
          >
            {o.label}
          </chakra.button>
        )
      })}
    </Flex>
  )
}
