import { chakra, Flex } from '@chakra-ui/react'

interface Props<T extends string> {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (v: T) => void
  testId?: string
}

const ring = { outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '2px' } as const

/** Pengalih segmen (mis. Mingguan | Kumulatif): satu pilihan aktif, tombol toggle dengan aria-pressed. */
export function Segmented<T extends string>({ label, value, options, onChange, testId }: Props<T>) {
  return (
    <Flex role="group" aria-label={label} data-testid={testId} borderWidth="1px" borderColor="grid.line" borderRadius="chip" overflow="hidden" h="9">
      {options.map((o, i) => {
        const on = o.value === value
        return (
          <chakra.button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            px="3.5"
            fontSize="sm"
            fontWeight={on ? 'semibold' : 'normal'}
            color="fg.default"
            bg={on ? 'accent.subtle' : 'transparent'}
            borderLeftWidth={i === 0 ? '0' : '1px'}
            borderColor="grid.line"
            cursor="pointer"
            transitionProperty="background-color"
            transitionDuration="faster"
            _hover={{ bg: on ? 'accent.subtle' : 'bg.subtle' }}
            _focusVisible={{ ...ring, outlineOffset: '-2px' }}
            _motionReduce={{ transition: 'none' }}
          >
            {o.label}
          </chakra.button>
        )
      })}
    </Flex>
  )
}
