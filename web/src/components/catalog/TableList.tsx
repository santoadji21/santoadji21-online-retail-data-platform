import { Box, chakra, Flex, Text } from '@chakra-ui/react'
import { useT } from '../../i18n'
import type { CatalogTable, UncontractedGold } from '../../catalog/catalog'

function Item({ name, selected, uncontracted, onPick }: { name: string; selected: boolean; uncontracted?: boolean; onPick: (n: string) => void }) {
  const t = useT()
  return (
    <chakra.button
      type="button"
      onClick={() => onPick(name)}
      aria-current={selected ? 'true' : undefined}
      display="flex"
      alignItems="center"
      flexWrap="wrap"
      columnGap="2.5"
      rowGap="1"
      textAlign="left"
      w="full"
      px="2.5"
      py="2"
      borderRadius="12px"
      bg={selected ? 'accent.subtle' : 'transparent'}
      color={selected ? 'accent.fg' : 'fg.default'}
      _hover={{ bg: selected ? 'accent.subtle' : 'bg.subtle' }}
      _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' }}
      cursor="pointer"
    >
      <Box as="i" aria-hidden="true" w="1.5" h="1.5" borderRadius="full" flexShrink={0} bg={selected ? 'accent.solid' : uncontracted ? 'rfm.attention' : 'grid.line'} />
      <Text as="span" fontFamily="mono" fontSize="13px" flex="1 1 auto" minW="0" overflowWrap="anywhere">{name}</Text>
      {uncontracted && (
        <Text as="span" px="1.5" borderRadius="6px" bg="orange.subtle" color="orange.fg" fontSize="10px" fontWeight="semibold" whiteSpace="nowrap" flexShrink={0}>{t('catalog.noContract')}</Text>
      )}
    </chakra.button>
  )
}

function Group({ title, count, note, tone, children }: { title: string; count: number; note?: string; tone: 'accent' | 'literal'; children: React.ReactNode }) {
  return (
    <Box as="section" aria-label={title}>
      <Flex align="center" justify="space-between" px="2" pt="1" pb="1.5">
        <Text as="b" fontSize="13px" fontWeight="semibold" color="fg.muted">{title}</Text>
        <Text as="span" fontSize="11px" fontWeight="semibold" px="2" borderRadius="pill" bg={tone === 'literal' ? 'orange.subtle' : 'blue.subtle'} color={tone === 'literal' ? 'orange.fg' : 'blue.fg'}>{count}</Text>
      </Flex>
      {note && <Text fontSize="12px" color="fg.muted" lineHeight="1.45" px="2" pb="2">{note}</Text>}
      <Flex direction="column" gap="0.5">{children}</Flex>
    </Box>
  )
}

export function TableList({ bronze, silver, gold, uncontracted, selected, onPick }: {
  bronze: CatalogTable[]
  silver: CatalogTable[]
  gold: CatalogTable[]
  uncontracted: UncontractedGold[]
  selected: string | null
  onPick: (name: string) => void
}) {
  const t = useT()
  return (
    <Flex direction="column" gap="3.5" minW="0">
      {bronze.length > 0 && (
        <Group title={t('catalog.layerBronze')} count={bronze.length} tone="accent">
          {bronze.map((x) => <Item key={x.name} name={x.name} selected={selected === x.name} onPick={onPick} />)}
        </Group>
      )}
      {silver.length > 0 && (
        <Group title={t('catalog.layerSilver')} count={silver.length} tone="accent">
          {silver.map((x) => <Item key={x.name} name={x.name} selected={selected === x.name} onPick={onPick} />)}
        </Group>
      )}
      {gold.length > 0 && (
        <Group title={t('catalog.layerGold')} count={gold.length} tone="accent">
          {gold.map((x) => <Item key={x.name} name={x.name} selected={selected === x.name} onPick={onPick} />)}
        </Group>
      )}
      {uncontracted.length > 0 && (
        <Group title={t('catalog.layerUncontracted')} count={uncontracted.length} note={t('catalog.uncontractedNote')} tone="literal">
          {uncontracted.map((x) => <Item key={x.name} name={x.name} selected={selected === x.name} uncontracted onPick={onPick} />)}
        </Group>
      )}
    </Flex>
  )
}
