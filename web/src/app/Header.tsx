import { Box, Flex, Text } from '@chakra-ui/react'
import { useMemo } from 'react'
import { NavLink } from 'react-router-dom'
import { PartialBadge } from '../components/PartialBadge'
import { usePipelineRunsQuery } from '../gql/hooks'
import { RUNS_FETCH_ROWS, groupRuns } from '../lib/pipeline'
import { serializeFilters } from '../lib/url'
import { useFiltersStore } from '../state/filters'

// Hanya halaman yang sudah ada; halaman irisan berikutnya menyusul.
const NAV_ITEMS = [
  { to: '/', label: 'Overview', end: true },
  { to: '/pipeline', label: 'Pipeline & DQ', end: false },
]

export interface HeaderProps {
  /** Rentang data; bila kosong tidak ditampilkan (tidak ada angka karangan). */
  dataFrom?: string
  dataTo?: string
  isPartial?: boolean
}

type Tone = 'ok' | 'bad' | 'busy' | 'unknown'
const TONE_COLOR: Record<Tone, string> = { ok: 'delta.up.fg', bad: 'delta.down.fg', busy: 'accent.solid', unknown: 'fg.muted' }

function usePipelineIndicator(): { tone: Tone; text: string } {
  const q = usePipelineRunsQuery({ last: RUNS_FETCH_ROWS }) // query sama dengan halaman Pipeline & DQ (cache dibagi)
  const rows = q.data?.pipelineRuns
  return useMemo(() => {
    if (q.isPending) return { tone: 'unknown', text: 'Memeriksa status pipeline…' }
    if (q.error) return { tone: 'unknown', text: 'Status pipeline tidak tersedia' }
    if (!rows || rows.length === 0) return { tone: 'unknown', text: 'Status pipeline tidak tersedia' }
    const status = groupRuns(rows)[0].status
    if (status === 'SUCCESS') return { tone: 'ok', text: 'Pipeline sehat' }
    if (status === 'RUNNING') return { tone: 'busy', text: 'Pipeline berjalan' }
    return { tone: 'bad', text: 'Pipeline bermasalah' }
  }, [q.isPending, q.error, rows])
}

export function Header({ dataFrom, dataTo, isPartial }: HeaderProps) {
  // Filter hidup di store; tautan membawa query string-nya supaya URL dan store tidak berpisah.
  const search = useFiltersStore((s) =>
    serializeFilters({ from: s.from, to: s.to, grain: s.grain, countries: s.countries, compareLastYear: s.compareLastYear }),
  )
  const status = usePipelineIndicator()
  return (
    <Flex as="header" bg="bg.panel" borderRadius="pill" boxShadow="card" px="5" py="3" align="center" gap="6" wrap="wrap">
      <Flex align="center" gap="3">
        <Flex aria-hidden w="8" h="8" borderRadius="chip" bg="accent.solid" color="bg.panel" align="center" justify="center" fontWeight="bold">
          R
        </Flex>
        <Text fontWeight="semibold" color="fg.default">Retail BI</Text>
      </Flex>
      <Flex as="nav" aria-label="Navigasi utama" gap="1">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={{ pathname: item.to, search }}
            end={item.end}
            style={{ textDecoration: 'none' }}
          >
            {({ isActive }) => (
              <Box
                as="span"
                display="inline-block"
                px="4"
                py="1.5"
                borderRadius="pill"
                fontSize="sm"
                fontWeight="medium"
                bg={isActive ? 'accent.subtle' : 'transparent'}
                color={isActive ? 'accent.fg' : 'fg.muted'}
                _hover={{ bg: 'bg.subtle' }}
              >
                {item.label}
              </Box>
            )}
          </NavLink>
        ))}
      </Flex>
      <Flex ml="auto" align="center" gap="3" wrap="wrap">
        {dataFrom && dataTo && (
          <Text fontSize="sm" color="fg.muted">{`Data ${dataFrom} → ${dataTo}`}</Text>
        )}
        {isPartial && <PartialBadge />}
        <Flex align="center" gap="2" role="status">
          <Box aria-hidden w="2" h="2" borderRadius="pill" bg={TONE_COLOR[status.tone]} />
          <Text fontSize="sm" color="fg.default">{status.text}</Text>
        </Flex>
      </Flex>
    </Flex>
  )
}
