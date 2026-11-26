import { Box, Flex, Heading, Input, Text } from '@chakra-ui/react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CATALOG_TABLES, UNCONTRACTED_MARTS } from '../catalog/catalog'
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

  const { processed, marts, uncontracted } = useMemo(() => {
    const hit = (name: string, cols: string[]) => !needle || name.toLowerCase().includes(needle) || cols.some((c) => c.toLowerCase().includes(needle))
    const certified = CATALOG_TABLES.filter((x) => hit(x.name, x.columns.map((c) => c.name)))
    return {
      processed: certified.filter((x) => x.layer === 'processed'),
      marts: certified.filter((x) => x.layer === 'marts'),
      uncontracted: UNCONTRACTED_MARTS.filter((x) => hit(x.name, [])),
    }
  }, [needle])

  const selected = params.get('table')
  const table = CATALOG_TABLES.find((x) => x.name === selected)
  const loose = table ? undefined : UNCONTRACTED_MARTS.find((x) => x.name === selected)
  const none = processed.length + marts.length + uncontracted.length === 0
  const pick = (name: string) => setParams({ table: name }, { replace: true })

  return (
    <Flex direction="column" gap="5" minW="0">
      <Flex direction="column" gap="2">
        <Heading as="h1" fontSize="3xl" fontWeight="semibold" letterSpacing="-0.02em" color="fg.default">{t('catalog.title')}</Heading>
        <Text color="fg.muted">{t('catalog.subtitle')}</Text>
        <Text color="fg.muted" fontSize="sm" data-testid="catalog-summary">
          {t('catalog.summary', { tables: CATALOG_TABLES.length, uncontracted: UNCONTRACTED_MARTS.length })}
        </Text>
      </Flex>
      <LayerFlow />
      <Input
        type="search"
        aria-label={t('catalog.searchLabel')}
        placeholder={t('catalog.searchPlaceholder')}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        maxW="md"
        bg="bg.panel"
        color="fg.default"
        borderColor="border.subtle"
      />
      <Flex direction={{ base: 'column', md: 'row' }} gap={{ base: '6', md: '8' }} align="flex-start" minW="0">
        <Box w={{ base: 'full', md: '280px' }} flexShrink={0} minW="0">
          {none ? <Text color="fg.muted">{t('catalog.noMatch', { q })}</Text> : <TableList processed={processed} marts={marts} uncontracted={uncontracted} selected={selected} onPick={pick} />}
        </Box>
        <Box flex="1" minW="0" w="full">
          {table ? <TableDetail table={table} /> : loose ? <UncontractedDetail mart={loose} /> : <Text color="fg.muted">{t('catalog.pickTable')}</Text>}
        </Box>
      </Flex>
    </Flex>
  )
}
