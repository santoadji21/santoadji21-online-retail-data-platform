import { Box, Flex, Text, chakra } from '@chakra-ui/react'
import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { MCP_CATALOG } from '../../docs/mcpCatalog'
import { useT } from '../../i18n'
import type { MessageKey } from '../../i18n/messages'

const GroupBtn = chakra('button')

const GROUP_LABEL: Record<(typeof MCP_CATALOG)[number]['id'], MessageKey> = {
  summary: 'docs.groupSummary',
  products: 'docs.groupProducts',
  countries: 'docs.groupCountries',
  customers: 'docs.groupCustomers',
  analytics: 'docs.groupAnalytics',
  pipeline: 'docs.groupPipeline',
}

function Item({ to, children, end }: { to: string; children: React.ReactNode; end?: boolean }) {
  return (
    <NavLink to={to} end={end} style={{ textDecoration: 'none' }}>
      {({ isActive }) => (
        <Flex
          as="span"
          align="center"
          minH="9"
          pl="3"
          pr="2"
          borderRadius="chip"
          fontSize="14px"
          fontWeight={isActive ? 'medium' : 'normal'}
          bg={isActive ? 'accent.subtle' : 'transparent'}
          color={isActive ? 'accent.fg' : 'fg.muted'}
          overflowWrap="anywhere"
          _hover={isActive ? undefined : { bg: 'bg.subtle', color: 'fg.default' }}
        >
          {children}
        </Flex>
      )}
    </NavLink>
  )
}

/** Sidebar dokumentasi: halaman awal, lalu tool dikelompokkan menurut topik (grup yang berisi halaman aktif terbuka). */
export function DocsSidebar() {
  const t = useT()
  const { pathname } = useLocation()
  const activeGroup = MCP_CATALOG.find((g) => g.tools.some((x) => pathname === `/docs/tools/${x.name}`))?.id
  const [open, setOpen] = useState<Record<string, boolean>>(() => (activeGroup ? { [activeGroup]: true } : {}))
  useEffect(() => {
    if (activeGroup) setOpen((o) => (o[activeGroup] ? o : { ...o, [activeGroup]: true }))
  }, [activeGroup])

  return (
    <Box as="nav" aria-label={t('docs.navLabel')} fontSize="14px">
      <Text fontWeight="semibold" color="fg.default" px="3" mb="2">{t('docs.sectionIntro')}</Text>
      <Flex direction="column" gap="0.5" mb="6">
        <Item to="/docs" end>{t('docs.pageProduct')}</Item>
        <Item to="/docs/platform">{t('docs.pagePlatform')}</Item>
        <Item to="/docs/data">{t('docs.pageData')}</Item>
      </Flex>
      <Text fontWeight="semibold" color="fg.default" px="3" mb="2">{t('docs.sectionMcp')}</Text>
      <Flex direction="column" gap="0.5" mb="6">
        <Item to="/docs/mcp">{t('docs.pageOverview')}</Item>
        <Item to="/docs/connect">{t('docs.pageConnect')}</Item>
      </Flex>
      <Text fontWeight="semibold" color="fg.default" px="3" mb="2">{t('docs.sectionTools')}</Text>
      <Flex direction="column" gap="0.5">
        {MCP_CATALOG.map((g) => {
          const isOpen = !!open[g.id]
          return (
            <Box key={g.id}>
              <GroupBtn
                type="button"
                aria-expanded={isOpen}
                aria-controls={`docs-group-${g.id}`}
                onClick={() => setOpen((o) => ({ ...o, [g.id]: !o[g.id] }))}
                w="full"
                display="flex"
                alignItems="center"
                justifyContent="space-between"
                minH="9"
                pl="3"
                pr="2"
                borderRadius="chip"
                fontSize="14px"
                color="fg.muted"
                cursor="pointer"
                textAlign="left"
                _hover={{ bg: 'bg.subtle', color: 'fg.default' }}
                _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' }}
              >
                {t(GROUP_LABEL[g.id])}
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform 120ms' }}><path d="M6 3.5l4.5 4.5L6 12.5" /></svg>
              </GroupBtn>
              {isOpen && (
                <Flex id={`docs-group-${g.id}`} direction="column" gap="0.5" ml="4" pl="2" my="0.5" borderLeftWidth="1px" borderColor="border.subtle">
                  {g.tools.map((x) => (
                    <Item key={x.name} to={`/docs/tools/${x.name}`}>{x.name}</Item>
                  ))}
                </Flex>
              )}
            </Box>
          )
        })}
      </Flex>
    </Box>
  )
}
