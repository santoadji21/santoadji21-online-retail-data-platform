import { Box, Stack } from '@chakra-ui/react'
import { useEffect, useRef } from 'react'
import { Outlet } from 'react-router-dom'
import { useKpisQuery } from '../gql/hooks'
import { Header } from './Header'
import { SectionTabs } from './SectionTabs'

/** Lebar maksimum konten utama; di layar lebih lebar konten ditengahkan. */
const CONTENT_MAX_W = '1440px'

export function Layout() {
  // Rentang data tanpa filter; bila gagal dimuat, header tidak menampilkan rentang.
  const kpis = useKpisQuery({}).data?.kpis
  const root = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLDivElement>(null)
  // Tinggi header (bisa membungkus di layar sempit) dibagikan sebagai --header-h agar bilah filter menempel tepat di bawahnya.
  useEffect(() => {
    const h = head.current
    const r = root.current
    if (!h || !r) return
    const set = () => r.style.setProperty('--header-h', `${h.offsetHeight}px`)
    set()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(set)
    ro.observe(h)
    return () => ro.disconnect()
  }, [])
  return (
    <Stack ref={root} minH="100vh" p="4" gap="4" bg="bg.canvas">
      {/* Header menempel di atas selebar layar (kaca: kanvas semi-transparan + blur). */}
      <Box ref={head} position="sticky" top="0" zIndex="1200" bg="bg.canvas/55" backdropFilter="blur(16px) saturate(1.5)" mx="-4" px="6" py="2.5" mt="-4">
        {/* Latar kaca tetap selebar layar; isinya dibatasi sama dengan lebar konten utama supaya sejajar di layar lebar. */}
        <Box w="full" maxW={`calc(${CONTENT_MAX_W} - 16px)`} mx="auto">
          <Header dataFrom={kpis?.dataFrom} dataTo={kpis?.dataTo} isPartial={kpis?.isPartial} />
        </Box>
      </Box>
      <Box as="main" flex="1" px="2" w="full" maxW={CONTENT_MAX_W} mx="auto">
        <SectionTabs />
        <Outlet />
      </Box>
    </Stack>
  )
}
