import { Box, Grid, Text } from '@chakra-ui/react'
import { Link, Route, Routes, useParams } from 'react-router-dom'
import { ArticleDoc } from '../components/docs/ArticleDoc'
import { ConnectDoc, OverviewDoc, ToolDoc } from '../components/docs/DocViews'
import { DocsSidebar } from '../components/docs/DocsSidebar'
import { PrevNext } from '../components/docs/PrevNext'
import { MCP_CATALOG } from '../docs/mcpCatalog'
import { useT } from '../i18n'

function ToolRoute() {
  const t = useT()
  const { name } = useParams()
  const tool = MCP_CATALOG.flatMap((g) => g.tools).find((x) => x.name === name)
  return tool ? <ToolDoc tool={tool} /> : <NotFound t={t} />
}

function NotFound({ t }: { t: ReturnType<typeof useT> }) {
  return (
    <Box>
      <Text color="fg.default" mb="3">{t('docs.notFound')}</Text>
      <Link to="/docs" style={{ color: 'inherit', textDecoration: 'underline' }}>{t('docs.backToOverview')}</Link>
    </Box>
  )
}

/** Halaman Docs: sidebar bertingkat di kiri, isi di kanan. Isi tool dibangkitkan dari server MCP (make docs-gen). */
export function Docs() {
  const t = useT()
  return (
    <Grid maxW="1200px" mx="auto" gap="6" templateColumns={{ base: 'minmax(0, 1fr)', md: '260px minmax(0, 1fr)' }} alignItems="start">
      <Box
        position={{ base: 'static', md: 'sticky' }}
        top="calc(var(--header-h, 64px) + 16px)"
        maxH={{ base: 'none', md: 'calc(100vh - var(--header-h, 64px) - 32px)' }}
        overflowY="auto"
        py="2"
      >
        <DocsSidebar />
      </Box>
      <Box as="article" py={{ base: '2', md: '4' }} px={{ base: '0', md: '4' }} minW="0">
        <Box maxW="820px">
          <Routes>
            <Route index element={<ArticleDoc id="product" />} />
            <Route path="platform" element={<ArticleDoc id="platform" />} />
            <Route path="data" element={<ArticleDoc id="data" />} />
            <Route path="mcp" element={<OverviewDoc />} />
            <Route path="connect" element={<ConnectDoc />} />
            <Route path="tools/:name" element={<ToolRoute />} />
            <Route path="*" element={<NotFound t={t} />} />
          </Routes>
          <PrevNext />
        </Box>
      </Box>
    </Grid>
  )
}
