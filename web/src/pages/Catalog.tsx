import { Box, chakra, Flex, Heading, Text } from '@chakra-ui/react'
import { IconSearch } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CATALOG_TABLES, UNCONTRACTED_GOLD } from '../catalog/catalog'
import { LayerFlow } from '../components/catalog/LayerFlow'
import { TableDetail, UncontractedDetail } from '../components/catalog/TableDetail'
import { TableList } from '../components/catalog/TableList'
import { useT } from '../i18n'

/** Katalog data dibangkitkan dari kontrak ODCS (make catalog-gen); tanpa query API dan tanpa hitungan baris. */
export function Catalog() {
  const t = useT()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()

  const { bronze, silver, gold, uncontracted } = useMemo(() => {
    const hit = (name: string, cols: string[]) => !needle || name.toLowerCase().includes(needle) || cols.some((c) => c.toLowerCase().includes(needle))
    const certified = CATALOG_TABLES.filter((x) => hit(x.name, x.columns.map((c) => c.name)))
    return {
      bronze: certified.filter((x) => x.layer === 'bronze'),
      silver: certified.filter((x) => x.layer === 'silver'),
      gold: certified.filter((x) => x.layer === 'gold'),
      uncontracted: UNCONTRACTED_GOLD.filter((x) => hit(x.name, [])),
    }
  }, [needle])

  // Tanpa ?table= : tabel pertama (paling atas) terbuka; nama yang tidak dikenal tetap menampilkan ajakan memilih.
  const selected = params.get('table') ?? (CATALOG_TABLES.find((x) => x.name === 'silver_sales') ?? CATALOG_TABLES.find((x) => x.layer === 'silver'))?.name ?? CATALOG_TABLES[0]?.name ?? null
  const table = CATALOG_TABLES.find((x) => x.name === selected)
  const loose = table ? undefined : UNCONTRACTED_GOLD.find((x) => x.name === selected)
  const none = bronze.length + silver.length + gold.length + uncontracted.length === 0
  const pick = (name: string) => setParams({ table: name }, { replace: true })

  return (
    <Flex direction="column" gap="5" minW="0">
      <Flex justify="space-between" align="flex-end" wrap="wrap" gap="3.5">
        <Box>
          <Heading as="h1" fontSize="3xl" fontWeight="semibold" letterSpacing="-0.02em" color="fg.default">{t('catalog.title')}</Heading>
          <Text color="fg.muted" mt="1">{t('catalog.subtitle')}</Text>
        </Box>
        <Flex data-testid="catalog-summary" gap="2.5" wrap="wrap">
          <Text as="span" whiteSpace="nowrap" bg="bg.panel" borderRadius="16px" px="4" py="2.5" fontSize="13px" color="fg.muted" boxShadow="soft">
            <Text as="b" fontSize="xl" fontWeight="semibold" color="accent.fg" mr="1.5">{CATALOG_TABLES.length}</Text>{' '}{t('catalog.statCertified')}
          </Text>
          <Text as="span" whiteSpace="nowrap" bg="bg.panel" borderRadius="16px" px="4" py="2.5" fontSize="13px" color="fg.muted" boxShadow="soft">
            <Text as="b" fontSize="xl" fontWeight="semibold" color="orange.fg" mr="1.5">{UNCONTRACTED_GOLD.length}</Text>{' '}{t('catalog.statUncontracted')}
          </Text>
        </Flex>
      </Flex>
      <LayerFlow />
      <Flex direction={{ base: 'column', md: 'row' }} gap="4" align="flex-start" minW="0">
        <Flex
          direction="column"
          gap="3.5"
          w={{ base: 'full', md: '330px' }}
          flexShrink={0}
          minW="0"
          p="4.5"
          borderRadius="card"
          bg="bg.panel"
          boxShadow="card"
          alignSelf={{ md: 'stretch' }}
        >
          <Flex as="label" align="center" gap="2.5" h="10" px="3.5" borderRadius="14px" bg="bg.subtle" color="fg.muted" css={{ '&:focus-within': { outline: '2px solid var(--chakra-colors-accent-solid)', outlineOffset: '1px' } }}>
            <IconSearch size={16} stroke={2} aria-hidden="true" />
            <chakra.input
              type="search"
              aria-label={t('catalog.searchLabel')}
              placeholder={t('catalog.searchPlaceholder')}
              value={q}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value)}
              flex="1"
              minW="0"
              bg="transparent"
              color="fg.default"
              fontSize="sm"
              border="0"
              outline="none"
              css={{ '&::placeholder': { color: 'var(--chakra-colors-fg-muted)' } }}
            />
          </Flex>
          <Box maxH={{ md: '760px' }} overflowY="auto">
            {none ? <Text color="fg.muted" fontSize="sm" px="2" py="3">{t('catalog.noMatch', { q })}</Text> : <TableList bronze={bronze} silver={silver} gold={gold} uncontracted={uncontracted} selected={selected} onPick={pick} />}
          </Box>
        </Flex>
        <Box flex="1" minW="0" w="full">
          {table ? <TableDetail table={table} /> : loose ? <UncontractedDetail mart={loose} /> : (
            <Text color="fg.muted" textAlign="center" bg="bg.panel" borderRadius="card" boxShadow="card" px="6" py="8" lineHeight="1.55">{t('catalog.pickTable')}</Text>
          )}
        </Box>
      </Flex>
    </Flex>
  )
}
