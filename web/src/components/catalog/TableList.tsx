import { Box, chakra, Flex, Text } from '@chakra-ui/react'
import { useT } from '../../i18n'
import type { CatalogTable, UncontractedMart } from '../../catalog/catalog'

function Item({ name, selected, hint, onPick }: { name: string; selected: boolean; hint?: string; onPick: (n: string) => void }) {
  return (
    <chakra.button
      type="button"
      onClick={() => onPick(name)}
      aria-current={selected ? 'true' : undefined}
      textAlign="left"
      w="full"
      px="3"
      py="2"
      borderRadius="8px"
      bg={selected ? 'accent.subtle' : 'transparent'}
      color={selected ? 'accent.fg' : 'fg.default'}
      _hover={{ bg: selected ? 'accent.subtle' : 'bg.subtle' }}
      cursor="pointer"
    >
      <Text as="span" fontFamily="mono" fontSize="13px" overflowWrap="anywhere">{name}</Text>
      {hint && <Text as="span" display="block" fontSize="xs" color="fg.muted">{hint}</Text>}
    </chakra.button>
  )
}

function Group({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <Box as="section" aria-label={title}>
      <Text fontSize="sm" fontWeight="semibold" color="fg.default" px="3" mb="1">{title}</Text>
      {note && <Text fontSize="xs" color="fg.muted" px="3" mb="1">{note}</Text>}
      <Flex direction="column" gap="0.5">{children}</Flex>
    </Box>
  )
}

export function TableList({ processed, marts, uncontracted, selected, onPick }: {
  processed: CatalogTable[]
  marts: CatalogTable[]
  uncontracted: UncontractedMart[]
  selected: string | null
  onPick: (name: string) => void
}) {
  const t = useT()
  return (
    <Flex direction="column" gap="4" minW="0">
      {processed.length > 0 && (
        <Group title={t('catalog.layerProcessed')}>
          {processed.map((x) => <Item key={x.name} name={x.name} selected={selected === x.name} onPick={onPick} />)}
        </Group>
      )}
      {marts.length > 0 && (
        <Group title={t('catalog.layerMarts')}>
          {marts.map((x) => <Item key={x.name} name={x.name} selected={selected === x.name} onPick={onPick} />)}
        </Group>
      )}
      {uncontracted.length > 0 && (
        <Group title={t('catalog.layerUncontracted')} note={t('catalog.uncontractedNote')}>
          {uncontracted.map((x) => <Item key={x.name} name={x.name} selected={selected === x.name} hint={t('catalog.noContract')} onPick={onPick} />)}
        </Group>
      )}
    </Flex>
  )
}
