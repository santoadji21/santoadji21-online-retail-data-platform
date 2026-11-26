import { Box, Flex, Heading, Text } from '@chakra-ui/react'
import { useT } from '../../i18n'
import { Chip, DocTable } from '../docs/DocTable'
import type { CatalogTable, UncontractedMart } from '../../catalog/catalog'

function Meta({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Box minW="0">
      <Text fontSize="xs" color="fg.muted">{label}</Text>
      <Text fontSize="15px" fontWeight="semibold" color="fg.default" overflowWrap="anywhere">{value}</Text>
    </Box>
  )
}

export function UncontractedDetail({ mart }: { mart: UncontractedMart }) {
  const t = useT()
  return (
    <Flex direction="column" gap="3" minW="0" data-testid="table-detail">
      <Heading as="h2" fontSize="xl" fontFamily="mono" fontWeight="semibold" color="fg.default" overflowWrap="anywhere">{mart.name}</Heading>
      <Text color="fg.muted">{t('catalog.noContract')}</Text>
      <Text color="fg.default">{mart.description || t('catalog.noDescription')}</Text>
      <Text color="fg.muted" fontSize="sm">{t('catalog.detailUncontracted')}</Text>
    </Flex>
  )
}

export function TableDetail({ table }: { table: CatalogTable }) {
  const t = useT()
  const flags = (c: CatalogTable['columns'][number]) => {
    const f: string[] = []
    if (c.primaryKey) f.push(t('catalog.flagPk'))
    if (c.required) f.push(t('catalog.flagRequired'))
    if (c.unique) f.push(t('catalog.flagUnique'))
    return f.join(', ') || '–'
  }
  return (
    <Flex direction="column" gap="4" minW="0" data-testid="table-detail">
      <Box>
        <Heading as="h2" fontSize="xl" fontFamily="mono" fontWeight="semibold" color="fg.default" overflowWrap="anywhere">{table.name}</Heading>
        <Text color="fg.muted" fontSize="sm" mt="1">{t('catalog.contractNote')}</Text>
      </Box>
      <Flex gap="6" wrap="wrap">
        <Meta label={t('catalog.layerLabel')} value={table.layer} />
        <Meta label={t('catalog.version')} value={table.version} />
        <Meta label={t('catalog.status')} value={table.status} />
        <Meta label={t('catalog.colName')} value={t.n('catalog.columnCount', table.columns.length)} />
        <Meta label={t('catalog.contractFile')} value={<Chip tone="literal">{table.contract}</Chip>} />
      </Flex>
      {table.description && <Text color="fg.default">{table.description}</Text>}
      {table.purpose && <Text color="fg.default"><Text as="span" fontWeight="semibold">{t('catalog.purpose')}: </Text>{table.purpose}</Text>}
      {table.limitations && <Text color="fg.muted" fontSize="sm"><Text as="span" fontWeight="semibold">{t('catalog.limitations')}: </Text>{table.limitations}</Text>}
      <DocTable
        label={t('catalog.columnsTable', { table: table.name })}
        head={[t('catalog.colName'), t('catalog.colType'), t('catalog.colFlags'), t('catalog.colDescription')]}
        rows={table.columns.map((c) => ({
          key: c.name,
          cells: [
            <Chip key="n" tone="key">{c.name}</Chip>,
            <Chip key="t" tone="string">{c.physicalType || c.logicalType}</Chip>,
            flags(c),
            c.description || '–',
          ],
        }))}
      />
      <Heading as="h3" fontSize="lg" fontWeight="semibold" color="fg.default" mt="2">{t('catalog.qualityTitle')}</Heading>
      {table.quality.length === 0 ? (
        <Text color="fg.muted">{t('catalog.qualityNone')}</Text>
      ) : (
        <DocTable
          label={t('catalog.qualityTable', { table: table.name })}
          head={[t('catalog.qualityName'), t('catalog.qualityCheck'), t('catalog.colDescription')]}
          rows={table.quality.map((q, i) => ({
            key: `${q.name}-${i}`,
            cells: [<Chip key="n" tone="key">{q.name}</Chip>, q.check ? <Chip key="c" tone="literal">{q.check}</Chip> : '–', q.description || '–'],
          }))}
        />
      )}
    </Flex>
  )
}
