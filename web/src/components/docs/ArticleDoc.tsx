import { Box, Flex, Text } from '@chakra-ui/react'
import { ARTICLES, type ArticleId, type Block } from '../../docs/articles'
import { useLangStore } from '../../i18n'
import { CodeBlock } from './CodeBlock'
import { Chip, DocTable } from './DocTable'
import { H1, H2, Lead, TONES } from './DocViews'
import { SECTION_ICONS } from './icons'

function BlockView({ b, label }: { b: Block; label: string }) {
  switch (b.kind) {
    case 'p':
      return <Text color="fg.default" lineHeight="1.7" maxW="70ch" mt="3">{b.text}</Text>
    case 'list':
      return (
        <Flex as="ul" direction="column" gap="2" pl="5" listStyleType="disc" color="fg.default" lineHeight="1.65" maxW="70ch" mt="3" css={{ '& > li::marker': { color: 'colors.fg.muted' } }}>
          {b.items.map((x) => <li key={x}>{x}</li>)}
        </Flex>
      )
    case 'steps':
      return (
        <Flex as="ol" direction="column" listStyleType="none" m="0" p="0" mt="3" borderTopWidth="1px" borderColor="border.subtle">
          {b.items.map((x, i) => (
            <Flex as="li" key={x.title} gap="4" py="3.5" borderBottomWidth="1px" borderColor="border.subtle">
              <Box as="span" aria-hidden="true" flexShrink={0} w="7" h="7" display="inline-flex" alignItems="center" justifyContent="center" borderRadius="full" bg="tint.accent" color="chipFg.accent" fontSize="13px" fontWeight="semibold">{i + 1}</Box>
              <Box minW="0">
                <Text fontWeight="semibold" color="fg.default">{x.title}</Text>
                <Text color="fg.muted" lineHeight="1.6" mt="0.5">{x.text}</Text>
              </Box>
            </Flex>
          ))}
        </Flex>
      )
    case 'table':
      return (
        <DocTable
          label={label}
          head={b.head}
          valueCol={b.valueCol}
          rows={b.rows.map((r) => ({ key: r[0], cells: r.map((c, i) => (i === 0 && b.monoFirst ? <Chip>{c}</Chip> : c)) }))}
        />
      )
    case 'card':
      return (
        <Box mt="4" maxW="70ch" bg="bg.panel" borderWidth="1px" borderColor="border.subtle" borderRadius="card" boxShadow="card" px={{ base: '5', md: '6' }} pt="1" pb="5">
          {b.blocks.map((x, i) => <BlockView key={i} b={x} label={label} />)}
        </Box>
      )
    case 'link':
      return (
        <Box mt="3">
          <a href={b.href} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--chakra-colors-accent-fg)', textDecoration: 'underline', textUnderlineOffset: '3px', overflowWrap: 'anywhere' }}>
            {b.text}
          </a>
        </Box>
      )
    case 'code':
      return <Box mt="3"><CodeBlock label={label} tabs={[{ id: 'sh', label: 'sh', code: b.code, lang: 'sh' }]} /></Box>
  }
}

/** Artikel statis (produk, platform, data), dua bahasa; isi di docs/articles.ts. */
export function ArticleDoc({ id }: { id: ArticleId }) {
  const lang = useLangStore((s) => s.lang)
  const a = ARTICLES[lang][id]
  return (
    <>
      <H1>{a.title}</H1>
      <Lead>{a.lead}</Lead>
      {a.sections.map((s, si) => (
        <section key={s.heading}>
          <H2 tone={TONES[si % TONES.length]} icon={SECTION_ICONS[s.icon]}>{s.heading}</H2>
          {s.blocks.map((b, i) => <BlockView key={i} b={b} label={s.heading} />)}
        </section>
      ))}
    </>
  )
}
