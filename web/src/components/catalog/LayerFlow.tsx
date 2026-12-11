import { Box, Flex, Heading, Text } from '@chakra-ui/react'
import { IconArrowRight } from '@tabler/icons-react'
import { Fragment } from 'react'
import { useT } from '../../i18n'
import type { MessageKey } from '../../i18n'

const STEPS: MessageKey[] = ['catalog.flowBronze', 'catalog.flowSilverLake', 'catalog.flowSilverDb', 'catalog.flowGold', 'catalog.flowApi']
/** Langkah yang disorot (lapisan gold: tempat sebagian besar tabel katalog ini berada). */
const HIGHLIGHT = 3

/** Strip alur lapisan data medallion bernomor; langkah gold disorot. Membungkus ke baris berikutnya di layar sempit. */
export function LayerFlow() {
  const t = useT()
  return (
    <Flex as="section" aria-label={t('catalog.flowTitle')} direction="column" gap="3.5" p={{ base: '5', md: '5.5' }} borderRadius="card" bg="bg.panel" boxShadow="card">
      <Heading as="h2" fontSize="md" fontWeight="semibold" color="fg.default">{t('catalog.flowTitle')}</Heading>
      <Flex as="ol" listStyleType="none" m="0" p="0" wrap="wrap" align="center" gap="2" data-testid="layer-flow">
        {STEPS.map((k, i) => {
          const hi = i === HIGHLIGHT
          return (
            <Fragment key={k}>
              <Flex as="li" align="center" gap="2" px="3.5" py="2" borderRadius="14px" bg={hi ? 'accent.solid' : 'bg.subtle'} color={hi ? 'accent.contrast' : 'fg.default'}>
                <Box as="b" aria-hidden="true" w="5" h="5" borderRadius="full" display="grid" placeItems="center" fontSize="11px" fontWeight="semibold" bg={hi ? 'accent.contrast' : 'blue.subtle'} color={hi ? 'accent.solid' : 'blue.fg'}>{i + 1}</Box>
                <Text as="span" fontFamily="mono" fontSize="13px">{t(k)}</Text>
              </Flex>
              {i < STEPS.length - 1 && (
                <Box as="li" aria-hidden="true" color="fg.muted" display="inline-flex" listStyleType="none"><IconArrowRight size={16} stroke={2} /></Box>
              )}
            </Fragment>
          )
        })}
      </Flex>
      <Text fontSize="13px" color="fg.muted" lineHeight="1.5">{t('catalog.flowNote')}</Text>
    </Flex>
  )
}
