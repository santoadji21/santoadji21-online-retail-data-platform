import { Box, Stack } from '@chakra-ui/react'
import { Outlet } from 'react-router-dom'
import { useKpisQuery } from '../gql/hooks'
import { Header } from './Header'

export function Layout() {
  // Rentang data tanpa filter; bila gagal dimuat, header tidak menampilkan rentang.
  const kpis = useKpisQuery({}).data?.kpis
  return (
    <Stack minH="100vh" p="4" gap="4" bg="bg.canvas">
      <Header dataFrom={kpis?.dataFrom} dataTo={kpis?.dataTo} isPartial={kpis?.isPartial} />
      <Box as="main" flex="1" px="2">
        <Outlet />
      </Box>
    </Stack>
  )
}
