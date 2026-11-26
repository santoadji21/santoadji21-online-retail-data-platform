import { Box, chakra, Flex } from '@chakra-ui/react'
import { useT } from '../../i18n'
import { Flag } from '../Flag'

interface Props {
  selected: readonly string[]
  onChange: (next: string[]) => void
}

const ring = { outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '2px' } as const

function CloseIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
      <path d="m2 2 6 6M8 2 2 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

/**
 * Pil negara terpilih: bendera, nama, dan tombol X per negara; "Hapus semua" muncul bila dua negara atau lebih.
 * Pencocokan hapus tidak peduli huruf besar/kecil (URL bisa berisi "france"). Tidak merender apa pun bila kosong.
 */
export function CountryPills({ selected, onChange }: Props) {
  const t = useT()
  if (selected.length === 0) return null
  const remove = (c: string) => onChange(selected.filter((x) => x.toLowerCase() !== c.toLowerCase()))
  return (
    <Flex
      as="ul"
      role="list"
      data-testid="country-pills"
      aria-label={t('filters.selectedCountries')}
      w="full"
      m="0"
      p="0"
      listStyleType="none"
      wrap="wrap"
      align="center"
      columnGap="2"
      rowGap="2"
    >
      {selected.map((c) => (
        <Flex
          as="li"
          key={c}
          align="center"
          gap="2"
          h="8"
          pl="2.5"
          pr="1"
          maxW="full"
          bg="bg.panel"
          boxShadow="soft"
          color="fg.default"
          borderRadius="pill"
          fontSize="13px"
          fontWeight="medium"
        >
          <Box as="span" display="inline-flex" flexShrink={0} aria-hidden="true">
            <Flag country={c} size={16} />
          </Box>
          <Box as="span" minW="0" overflow="hidden" textOverflow="ellipsis" whiteSpace="nowrap">{c}</Box>
          <chakra.button
            type="button"
            aria-label={t('filters.removeCountry', { country: c })}
            onClick={() => remove(c)}
            display="inline-flex"
            alignItems="center"
            justifyContent="center"
            flexShrink={0}
            w="6"
            h="6"
            borderRadius="full"
            bg="transparent"
            color="fg.muted"
            cursor="pointer"
            transitionProperty="background-color, color"
            transitionDuration="faster"
            _hover={{ bg: 'accent.subtle', color: 'accent.fg' }}
            _focusVisible={ring}
            _active={{ transform: 'translateY(1px)' }}
            _motionReduce={{ transition: 'none', _active: { transform: 'none' } }}
          >
            <CloseIcon />
          </chakra.button>
        </Flex>
      ))}
      {selected.length >= 2 && (
        <chakra.button
          type="button"
          onClick={() => onChange([])}
          h="8"
          px="2.5"
          borderRadius="pill"
          fontSize="13px"
          fontWeight="medium"
          color="accent.fg"
          bg="transparent"
          cursor="pointer"
          whiteSpace="nowrap"
          transitionProperty="background-color"
          transitionDuration="faster"
          _hover={{ bg: 'accent.subtle' }}
          _focusVisible={ring}
          _active={{ transform: 'translateY(1px)' }}
          _motionReduce={{ transition: 'none', _active: { transform: 'none' } }}
        >
          {t('filters.clearCountries')}
        </chakra.button>
      )}
    </Flex>
  )
}
