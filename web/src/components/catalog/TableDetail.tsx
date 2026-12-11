import { Box, Flex, Grid, Heading, Table, Text } from '@chakra-ui/react'
import { useLocale, useT } from '../../i18n'
import { trCatalog } from '../../catalog/catalogEn'
import { ExportMenu } from '../export/ExportMenu'
import { catalogTable } from '../../lib/export/adapters/catalog'
import { zebraCell, zebraHead, zebraTable } from '../pipeline/rowStyle'
import type { CatalogColumn, CatalogTable, UncontractedMart } from '../../catalog/catalog'

function TypeChip({ children }: { children: React.ReactNode }) {
  return <Text as="span" fontFamily="mono" fontSize="12px" px="2" py="0.5" borderRadius="8px" bg="gray.subtle" color="fg.default" whiteSpace="nowrap">{children}</Text>
}

const CARD = { borderRadius: 'card', bg: 'bg.panel', boxShadow: 'card' } as const

function Pill({ tone, children }: { tone: 'accent' | 'literal' | 'ok'; children: React.ReactNode }) {
  const bg = tone === 'ok' ? 'green.subtle' : tone === 'literal' ? 'orange.subtle' : 'blue.subtle'
  const fg = tone === 'ok' ? 'green.fg' : tone === 'literal' ? 'orange.fg' : 'blue.fg'
  return (
    <Flex as="span" align="center" gap="1.5" px="3" py="1" borderRadius="pill" bg={bg} color={fg} fontSize="12px" fontWeight="semibold" flexShrink={0}>
      <Box as="i" aria-hidden="true" w="1.5" h="1.5" borderRadius="full" bg="currentColor" />
      {children}
    </Flex>
  )
}

function Tile({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Box minW="0" bg="bg.subtle" borderRadius="14px" px="3.5" py="3">
      <Text fontSize="12px" color="fg.muted">{label}</Text>
      <Text fontSize="15px" fontWeight="semibold" color="fg.default" mt="0.5" overflowWrap="anywhere">{value}</Text>
    </Box>
  )
}

function Callout({ tone, label, children }: { tone: 'accent' | 'literal'; label?: string; children: React.ReactNode }) {
  const amber = tone === 'literal'
  return (
    <Box borderRadius="14px" px="4" py="3" bg={amber ? 'orange.subtle' : 'accent.subtle'} color={amber ? 'orange.fg' : 'fg.default'} fontSize={amber ? '13px' : '14px'} lineHeight="1.5">
      {label && <Text as="b" fontWeight="semibold" color={amber ? 'inherit' : 'blue.fg'}>{label}</Text>}{label ? ' · ' : ''}{children}
    </Box>
  )
}

function Head({ eyebrow, name, pill }: { eyebrow: string; name: string; pill: React.ReactNode }) {
  return (
    <Flex justify="space-between" align="flex-start" gap="3" wrap="wrap">
      <Box minW="0">
        <Text fontSize="13px" color="fg.muted">{eyebrow}</Text>
        <Heading as="h2" mt="1" fontSize="2xl" fontFamily="mono" fontWeight="medium" color="fg.default" overflowWrap="anywhere">{name}</Heading>
      </Box>
      {pill}
    </Flex>
  )
}

export function UncontractedDetail({ mart }: { mart: UncontractedMart }) {
  const t = useT()
  const lang = useLocale()
  return (
    <Flex direction="column" gap="4" minW="0" p={{ base: '5', md: '6' }} {...CARD} data-testid="table-detail">
      <Head eyebrow={t('catalog.layerOf', { layer: 'marts' })} name={mart.name} pill={<Pill tone="literal">{t('catalog.noContract')}</Pill>} />
      <Text color="fg.default" lineHeight="1.55">{mart.description ? trCatalog(mart.description, lang) : t('catalog.noDescription')}</Text>
      <Callout tone="literal">{t('catalog.detailUncontracted')}</Callout>
    </Flex>
  )
}

export function TableDetail({ table }: { table: CatalogTable }) {
  const t = useT()
  const lang = useLocale()
  const tr = (x: string) => trCatalog(x, lang)
  const flagPills = (c: CatalogColumn) => {
    const f: string[] = []
    if (c.primaryKey) f.push(t('catalog.flagPk'))
    if (c.required) f.push(t('catalog.flagRequired'))
    if (c.unique) f.push(t('catalog.flagUnique'))
    if (f.length === 0) f.push(t('catalog.flagOptional'))
    return (
      <Flex gap="1" wrap="wrap">
        {f.map((x) => (
          <Text key={x} as="span" px="2" borderRadius="pill" fontSize="11px" fontWeight="semibold" bg={x === t('catalog.flagOptional') ? 'gray.subtle' : 'accent.subtle'} color={x === t('catalog.flagOptional') ? 'gray.fg' : 'accent.fg'}>{x}</Text>
        ))}
      </Flex>
    )
  }
  const headCells = [t('catalog.colName'), t('catalog.colType'), t('catalog.colFlags'), t('catalog.colDescription')]
  return (
    <Flex direction="column" gap="4" minW="0" data-testid="table-detail">
      <Flex direction="column" gap="4" p={{ base: '5', md: '6' }} {...CARD}>
        <Head eyebrow={t('catalog.layerOf', { layer: table.layer })} name={table.name} pill={<Pill tone="accent">{t('catalog.certified')}</Pill>} />
        <Grid gap="3" templateColumns="repeat(auto-fit, minmax(130px, 1fr))">
          <Tile label={t('catalog.layerLabel')} value={table.layer} />
          <Tile label={t('catalog.version')} value={table.version} />
          <Tile label={t('catalog.status')} value={table.status} />
          <Tile label={t('catalog.columnsHeading')} value={t.n('catalog.columnCount', table.columns.length)} />
          <Tile label={t('catalog.contractFile')} value={<Text as="span" fontFamily="mono" fontSize="13px">{table.contract}</Text>} />
        </Grid>
        <Text color="fg.muted" fontSize="13px">{t('catalog.contractNote')}</Text>
        {table.description && <Text color="fg.default" lineHeight="1.55">{tr(table.description)}</Text>}
        {(table.purpose || table.limitations) && (
          <Flex direction="column" gap="2">
            {table.purpose && <Callout tone="accent" label={t('catalog.purpose')}>{tr(table.purpose)}</Callout>}
            {table.limitations && <Callout tone="literal" label={t('catalog.limitations')}>{tr(table.limitations)}</Callout>}
          </Flex>
        )}
      </Flex>

      <Flex direction="column" gap="3" p={{ base: '5', md: '6' }} {...CARD}>
        <Flex justify="space-between" align="baseline">
          <Heading as="h3" fontSize="17px" fontWeight="semibold" color="fg.default">{t('catalog.columnsHeading')}</Heading>
          <Flex align="center" gap="3">
            <Text fontSize="12px" color="fg.muted">{t.n('catalog.columnCount', table.columns.length)}</Text>
            <ExportMenu disabled={table.columns.length === 0} getTable={() => catalogTable(table, { lang })} />
          </Flex>
        </Flex>
        <Box overflowX="auto">
          <Table.Root size="sm" aria-label={t('catalog.columnsTable', { table: table.name })} minW="600px" css={zebraTable} bg="transparent">
            <Table.Header>
              <Table.Row bg="transparent">{headCells.map((h) => <Table.ColumnHeader key={h} {...zebraHead}>{h}</Table.ColumnHeader>)}</Table.Row>
            </Table.Header>
            <Table.Body>
              {table.columns.map((c, i) => (
                <Table.Row key={c.name} bg="transparent">
                  <Table.Cell {...zebraCell(i, 0, 3)} verticalAlign="top"><Text as="span" fontFamily="mono" fontSize="13px" fontWeight="medium" color="blue.fg" overflowWrap="anywhere">{c.name}</Text></Table.Cell>
                  <Table.Cell {...zebraCell(i, 1, 3)} verticalAlign="top"><TypeChip>{c.physicalType || c.logicalType}</TypeChip></Table.Cell>
                  <Table.Cell {...zebraCell(i, 2, 3)} verticalAlign="top">{flagPills(c)}</Table.Cell>
                  <Table.Cell {...zebraCell(i, 3, 3)} verticalAlign="top" color="fg.muted" lineHeight="1.45">{c.description ? tr(c.description) : '–'}</Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        </Box>
      </Flex>

      <Flex direction="column" gap="3" p={{ base: '5', md: '6' }} {...CARD}>
        <Heading as="h3" fontSize="17px" fontWeight="semibold" color="fg.default">{t('catalog.rulesHeading')}</Heading>
        {table.quality.length === 0 ? (
          <Text color="fg.muted">{t('catalog.qualityNone')}</Text>
        ) : (
          <Grid role="table" aria-label={t('catalog.qualityTable', { table: table.name })} gap="3" templateColumns="repeat(auto-fit, minmax(260px, 1fr))">
            {table.quality.map((q, i) => (
              <Flex key={`${q.name}-${i}`} role="row" direction="column" gap="2.5" bg="bg.subtle" borderRadius="18px" px="4.5" py="4">
                <Flex justify="space-between" align="center" gap="2" wrap="wrap">
                  <Text role="cell" as="span" fontFamily="mono" fontSize="13px" fontWeight="medium" color="blue.fg" overflowWrap="anywhere">{q.name}</Text>
                  {q.check && <Text role="cell" as="span" px="2" borderRadius="8px" bg="bg.panel" fontFamily="mono" fontSize="11px" color="fg.default" whiteSpace="nowrap">{q.check}</Text>}
                </Flex>
                <Text role="cell" fontSize="13px" lineHeight="1.5" color="fg.muted">{q.description ? tr(q.description) : '–'}</Text>
              </Flex>
            ))}
          </Grid>
        )}
      </Flex>
    </Flex>
  )
}
