import { Box, Flex, Heading, Link as ChakraLink, Stack } from '@chakra-ui/react'
import { NavLink, Outlet } from 'react-router-dom'

// Hanya halaman irisan 1; Pelanggan/Produk/Negara/Calendar/Catalog menyusul di irisan berikutnya.
const NAV_ITEMS = [
  { to: '/', label: 'Overview', end: true },
  { to: '/pipeline', label: 'Pipeline & DQ', end: false },
]

export function Layout() {
  return (
    <Flex minH="100vh">
      <Box as="nav" aria-label="Navigasi utama" w="56" p="4" borderRightWidth="1px">
        <Heading size="md" mb="6">
          Retail BI
        </Heading>
        <Stack gap="1">
          {NAV_ITEMS.map((item) => (
            <ChakraLink key={item.to} asChild px="3" py="2" borderRadius="md" _hover={{ bg: 'bg.muted' }}>
              <NavLink to={item.to} end={item.end}>
                {item.label}
              </NavLink>
            </ChakraLink>
          ))}
        </Stack>
      </Box>
      <Box as="main" flex="1" p="6">
        <Outlet />
      </Box>
    </Flex>
  )
}
