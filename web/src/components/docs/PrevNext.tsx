import { Box, Flex, Text } from '@chakra-ui/react'
import { Link, useLocation } from 'react-router-dom'
import { neighbours, type DocPage } from '../../docs/order'
import { useT } from '../../i18n'

function Cell({ page, dir }: { page: DocPage; dir: 'prev' | 'next' }) {
  const t = useT()
  const label = 'key' in page.label ? t(page.label.key) : page.label.text
  const isPrev = dir === 'prev'
  return (
    <Link to={page.path} rel={dir} style={{ textDecoration: 'none', flex: '1 1 0', minWidth: 0 }}>
      <Flex
        align="center"
        gap="3"
        px="4"
        py="3"
        minH="16"
        borderWidth="1px"
        borderColor="border.subtle"
        borderRadius="chip"
        direction={isPrev ? 'row' : 'row-reverse'}
        textAlign={isPrev ? 'left' : 'right'}
        color="fg.muted"
        _hover={{ bg: 'bg.subtle', color: 'fg.default', borderColor: 'accent.solid' }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, transform: isPrev ? 'none' : 'scaleX(-1)' }}><path d="M10 3.5L5.5 8l4.5 4.5" /></svg>
        <Box minW="0" flex="1">
          <Text fontSize="13px" color="chipFg.key">{isPrev ? t('docs.prev') : t('docs.next')}</Text>
          <Text color="fg.default" fontWeight="medium" overflowWrap="anywhere">{label}</Text>
        </Box>
      </Flex>
    </Link>
  )
}

/** Tombol Sebelumnya dan Berikutnya di dasar halaman; urutan baca dari docs/order.ts. */
export function PrevNext() {
  const t = useT()
  const { pathname } = useLocation()
  const { prev, next } = neighbours(pathname)
  if (!prev && !next) return null
  return (
    <Flex as="nav" aria-label={t('docs.pagerLabel')} gap="3" mt="14" pt="6" borderTopWidth="1px" borderColor="border.subtle">
      {prev ? <Cell page={prev} dir="prev" /> : <Box flex="1 1 0" />}
      {next ? <Cell page={next} dir="next" /> : <Box flex="1 1 0" />}
    </Flex>
  )
}
