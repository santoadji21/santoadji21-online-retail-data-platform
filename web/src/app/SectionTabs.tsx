import { Box, Flex } from '@chakra-ui/react'
import { NavLink, useLocation } from 'react-router-dom'
import { useT } from '../i18n'
import { serializeFilters } from '../lib/url'
import { useFiltersStore } from '../state/filters'
import { activeGroup } from './nav'

/** Bilah tab kelompok aktif, di atas isi halaman. Tidak tampil bila kelompok hanya punya satu tab. */
export function SectionTabs() {
  const t = useT()
  const { pathname } = useLocation()
  const search = useFiltersStore((s) =>
    serializeFilters({ from: s.from, to: s.to, grain: s.grain, countries: s.countries, compareLastYear: s.compareLastYear }),
  )
  const group = activeGroup(pathname)
  if (!group || group.tabs.length < 2) return null
  return (
    <Flex as="nav" aria-label={t('layout.subNavLabel')} gap="1" mb="4" overflowX="auto" css={{ scrollbarWidth: 'none' }}>
      {group.tabs.map((tab) => (
        <NavLink key={tab.to} to={{ pathname: tab.to, search: group.plain ? '' : search }} end={tab.end} style={{ textDecoration: 'none', flexShrink: 0 }}>
          {({ isActive }) => (
            <Box
              as="span"
              display="inline-block"
              px="4"
              py="1.5"
              borderRadius="pill"
              fontSize="sm"
              fontWeight="medium"
              whiteSpace="nowrap"
              bg={isActive ? 'accent.subtle' : 'transparent'}
              color={isActive ? 'accent.fg' : 'fg.muted'}
              _hover={{ bg: isActive ? 'accent.subtle' : 'bg.subtle' }}
            >
              {t(tab.label)}
            </Box>
          )}
        </NavLink>
      ))}
    </Flex>
  )
}
