import { Box, Flex, chakra } from '@chakra-ui/react'
import { useId, useState } from 'react'
import { KIND_COLOR, tokenizeJsonLine } from '../../lib/highlight'
import { CopyButton } from './CopyButton'

/** Logo kecil di tab: `mono` memakai berkas sebagai topeng berwarna teks (mengikuti mode terang/gelap); selain itu berkas dipakai apa adanya. */
export interface TabIcon { src: string; mono?: boolean }
export interface CodeTab { id: string; label: string; code: string; lang: 'json' | 'sh'; icon?: TabIcon }

function TabLogo({ icon }: { icon: TabIcon }) {
  if (icon.mono) {
    return <Box as="span" aria-hidden="true" flexShrink={0} w="4" h="4" bg="currentColor" css={{ maskImage: `url(${icon.src})`, WebkitMaskImage: `url(${icon.src})`, maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat', maskPosition: 'center', WebkitMaskPosition: 'center', maskSize: 'contain', WebkitMaskSize: 'contain' }} />
  }
  return <chakra.img src={icon.src} alt="" aria-hidden="true" flexShrink={0} w="4" h="4" objectFit="contain" />
}

const TabBtn = chakra('button')

/** Blok kode dengan tab, nomor baris, dan tombol salin. Warna lewat token `code.*`. */
export function CodeBlock({ tabs, label }: { tabs: CodeTab[]; label: string }) {
  const uid = useId()
  const [active, setActive] = useState(tabs[0].id)
  const tab = tabs.find((x) => x.id === active) ?? tabs[0]
  const lines = tab.code.split('\n')
  return (
    <Box bg="code.bg" borderRadius="chip" borderWidth="1px" borderColor="border.subtle" overflow="hidden">
      <Flex align="center" justify="space-between" px="3" py="2" borderBottomWidth="1px" borderColor="border.subtle">
        <Flex role="tablist" aria-label={label} gap="1">
          {tabs.map((x) => (
            <TabBtn
              key={x.id}
              type="button"
              role="tab"
              id={`${uid}-tab-${x.id}`}
              aria-selected={x.id === tab.id}
              aria-controls={`${uid}-panel`}
              tabIndex={x.id === tab.id ? 0 : -1}
              onClick={() => setActive(x.id)}
              onKeyDown={(e: React.KeyboardEvent) => {
                const i = tabs.findIndex((y) => y.id === tab.id)
                const next = e.key === 'ArrowRight' ? tabs[(i + 1) % tabs.length] : e.key === 'ArrowLeft' ? tabs[(i - 1 + tabs.length) % tabs.length] : null
                if (next) {
                  e.preventDefault()
                  setActive(next.id)
                  document.getElementById(`${uid}-tab-${next.id}`)?.focus()
                }
              }}
              display="inline-flex"
              alignItems="center"
              gap="2"
              px="3"
              h="7"
              borderRadius="chip"
              fontFamily="mono"
              fontSize="13px"
              cursor="pointer"
              bg={x.id === tab.id ? 'bg.panel' : 'transparent'}
              color={x.id === tab.id ? 'fg.default' : 'fg.muted'}
              boxShadow={x.id === tab.id ? 'soft' : 'none'}
              _hover={{ color: 'fg.default' }}
              _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' }}
            >
              {x.icon && <TabLogo icon={x.icon} />}
              {x.label}
            </TabBtn>
          ))}
        </Flex>
        <CopyButton text={tab.code} />
      </Flex>
      <Box id={`${uid}-panel`} role="tabpanel" aria-labelledby={`${uid}-tab-${tab.id}`} tabIndex={0} overflowX="auto" py="3" _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '-2px' }}>
        <chakra.pre m="0" fontFamily="mono" fontSize="13px" lineHeight="1.7" minW="max-content">
          {lines.map((line, i) => (
            <Flex key={i} as="div" px="4">
              <Box as="span" aria-hidden="true" w="6" mr="4" flexShrink={0} textAlign="right" color="code.lineno" userSelect="none">{i + 1}</Box>
              <Box as="span" whiteSpace="pre">
                {tab.lang === 'json'
                  ? tokenizeJsonLine(line).map((tk, j) => <Box as="span" key={j} color={KIND_COLOR[tk.kind]}>{tk.text}</Box>)
                  : <Box as="span" color={line.trimStart().startsWith('#') ? 'code.punct' : 'fg.default'}>{line}</Box>}
              </Box>
            </Flex>
          ))}
        </chakra.pre>
      </Box>
    </Box>
  )
}
