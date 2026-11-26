import { Box, Flex, Text } from '@chakra-ui/react'
import { Fragment } from 'react'
import { useT } from '../../i18n'
import type { MessageKey } from '../../i18n'

const STEPS: MessageKey[] = ['catalog.flowRaw', 'catalog.flowProcessed', 'catalog.flowRawLake', 'catalog.flowStaging', 'catalog.flowMarts', 'catalog.flowApi']

/** Strip statis alur lapisan data; membungkus ke baris berikutnya di layar sempit. */
export function LayerFlow() {
  const t = useT()
  return (
    <Box as="section" aria-label={t('catalog.flowTitle')}>
      <Text fontSize="sm" fontWeight="semibold" color="fg.default" mb="2">{t('catalog.flowTitle')}</Text>
      <Flex as="ol" listStyleType="none" m="0" p="0" wrap="wrap" align="center" gap="2" data-testid="layer-flow">
        {STEPS.map((k, i) => (
          <Fragment key={k}>
            <Box as="li" px="3" py="1.5" borderRadius="8px" bg="tint.accent" color="chipFg.accent" fontFamily="mono" fontSize="13px">{t(k)}</Box>
            {i < STEPS.length - 1 && <Text as="li" aria-hidden color="fg.muted" listStyleType="none">→</Text>}
          </Fragment>
        ))}
      </Flex>
      <Text fontSize="sm" color="fg.muted" mt="2">{t('catalog.flowNote')}</Text>
    </Box>
  )
}
