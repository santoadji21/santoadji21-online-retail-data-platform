import { Box, Flex, Heading, Text } from '@chakra-ui/react'
import { IconBolt, IconCode, IconLayoutGrid, IconListDetails, IconPackage, IconPlugConnected, IconSettings, IconShieldCheck, IconTerminal2, type Icon } from '@tabler/icons-react'
import { Link } from 'react-router-dom'
import { MCP_CATALOG, type DocTool } from '../../docs/mcpCatalog'
import { useLangStore, useT } from '../../i18n'
import type { MessageKey } from '../../i18n/messages'
import { CodeBlock } from './CodeBlock'
import { Chip, DocTable } from './DocTable'
import { MethodBar } from './MethodBar'

export const H1 = ({ children }: { children: React.ReactNode }) => (
  <Heading as="h1" fontSize="28px" fontWeight="semibold" color="fg.default" lineHeight="1.2" overflowWrap="anywhere" minW="0">{children}</Heading>
)
/** Nada per bagian, diputar: latar `tint.*` dan teks/ikon `chipFg.*` (netral di mode terang, berwarna di mode gelap). */
export const TONES = ['key', 'string', 'literal', 'accent'] as const
export type Tone = (typeof TONES)[number]
export const toneFg = (t: Tone) => `chipFg.${t}`
export const toneBg = (t: Tone) => `tint.${t}`

/** Judul bagian dengan chip ikon Tabler berwarna di depannya. */
export const H2 = ({ children, tone = 'key', icon: IconCmp }: { children: React.ReactNode; tone?: Tone; icon: Icon }) => (
  <Heading as="h2" display="flex" alignItems="center" gap="3" fontSize="18px" fontWeight="semibold" color="fg.default" mt="10" mb="3">
    <Box as="span" aria-hidden="true" flexShrink={0} w="8" h="8" display="inline-flex" alignItems="center" justifyContent="center" borderRadius="10px" bg={toneBg(tone)} color={toneFg(tone)}>
      <IconCmp size={18} stroke={1.9} />
    </Box>
    {children}
  </Heading>
)

export const Lead = ({ children }: { children: React.ReactNode }) => (
  <Text color="fg.muted" fontSize={{ base: '15px', md: '16px' }} lineHeight="1.6" mt="2" maxW="70ch">{children}</Text>
)

const GROUP_LABEL: Record<string, MessageKey> = {
  summary: 'docs.groupSummary', products: 'docs.groupProducts', countries: 'docs.groupCountries',
  customers: 'docs.groupCustomers', analytics: 'docs.groupAnalytics', pipeline: 'docs.groupPipeline',
}

const TOTAL = MCP_CATALOG.reduce((n, g) => n + g.tools.length, 0)

export function OverviewDoc() {
  const t = useT()
  return (
    <>
      <H1>{t('docs.overviewTitle')}</H1>
      <Lead>{t('docs.overviewLead')}</Lead>
      <H2 icon={IconPackage}>{t('docs.overviewContentsHeading')}</H2>
      <Text color="fg.default" lineHeight="1.6">{t.n('docs.overviewContents', TOTAL)}</Text>
      <H2 icon={IconShieldCheck} tone="string">{t('docs.overviewRulesHeading')}</H2>
      <Flex as="ul" direction="column" gap="2" pl="5" listStyleType="disc" color="fg.default" lineHeight="1.6" maxW="70ch">
        {(['docs.ruleReadOnly', 'docs.ruleCurrency', 'docs.ruleProvenance', 'docs.ruleRange'] as const).map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </Flex>
      <H2 icon={IconLayoutGrid} tone="literal">{t('docs.overviewGroupsHeading')}</H2>
      <Box as="ul" listStyleType="none" m="0" p="0" borderTopWidth="1px" borderColor="border.subtle">
        {MCP_CATALOG.map((g) => (
          <li key={g.id}>
            <Link to={`/docs/tools/${g.tools[0].name}`} style={{ textDecoration: 'none' }}>
              <Flex justify="space-between" align="baseline" gap="4" py="3" borderBottomWidth="1px" borderColor="border.subtle" _hover={{ bg: 'bg.subtle' }} px="2">
                <Text color="fg.default" fontWeight="medium">{t(GROUP_LABEL[g.id])}</Text>
                <Text color={toneFg(TONES[MCP_CATALOG.indexOf(g) % TONES.length])} fontFamily="mono" fontSize="13px">{t('docs.toolCount', { count: g.tools.length })}</Text>
              </Flex>
            </Link>
          </li>
        ))}
      </Box>
    </>
  )
}

const ENDPOINT = 'http://127.0.0.1:28091/mcp'

const LOCAL = `# .env: MCP_AUTH=none
make up && make bi-up
make mcp-run
claude mcp add --scope local --transport http retail-bi ${ENDPOINT}`

const TOKEN = `export MCP_TOKEN=...
make mcp-run
claude mcp add --scope local --transport http retail-bi ${ENDPOINT} \\
  --header "Authorization: Bearer $MCP_TOKEN"`

const STDIO = JSON.stringify(
  { mcpServers: { 'retail-bi': { command: '/ABSOLUT/PATH/api/bin/retail-bi-mcp', args: ['--transport', 'stdio'], env: { MCP_API_URL: 'http://127.0.0.1:28090/query' } } } },
  null,
  2,
)

export function ConnectDoc() {
  const t = useT()
  const env: [string, MessageKey][] = [['MCP_AUTH', 'docs.envAuth'], ['MCP_TOKEN', 'docs.envToken'], ['MCP_PORT', 'docs.envPort'], ['MCP_HOST', 'docs.envHost']]
  return (
    <>
      <H1>{t('docs.connectTitle')}</H1>
      <Lead>{t('docs.connectLead')}</Lead>
      <H2 icon={IconPlugConnected}>{t('docs.connectEndpointHeading')}</H2>
      <MethodBar method="HTTP" value={ENDPOINT} />
      <Text color="fg.muted" fontSize="14px" mt="2">{t('docs.connectEndpointNote')}</Text>
      <H2 icon={IconTerminal2} tone="string">{t('docs.connectClientHeading')}</H2>
      <CodeBlock
        label={t('docs.connectClientHeading')}
        tabs={[
          { id: 'local', label: t('docs.tabLocal'), code: LOCAL, lang: 'sh' },
          { id: 'token', label: t('docs.tabToken'), code: TOKEN, lang: 'sh' },
          { id: 'stdio', label: t('docs.tabStdio'), code: STDIO, lang: 'json' },
        ]}
      />
      <Text color="fg.muted" fontSize="14px" mt="2" maxW="70ch">{t('docs.connectLocalNote')} {t('docs.connectTokenNote')} {t('docs.connectStdioNote')}</Text>
      <H2 icon={IconSettings} tone="literal">{t('docs.connectEnvHeading')}</H2>
      <DocTable
        label={t('docs.connectEnvHeading')}
        head={[t('docs.colVariable'), t('docs.colMeaning')]}
        rows={env.map(([name, msg]) => ({ key: name, cells: [<Chip key="n" tone="literal">{name}</Chip>, t(msg)] }))}
      />
    </>
  )
}

function requestJson(tool: DocTool) {
  return JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool.name, arguments: tool.example } }, null, 2)
}

const RESPONSE = JSON.stringify(
  { data: '…', provenance: { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', currency: 'GBP', partialPeriods: false, thinCountries: ['…'], source: '…', note: '…' } },
  null,
  2,
)

export function ToolDoc({ tool }: { tool: DocTool }) {
  const t = useT()
  const en = useLangStore((s) => s.lang) === 'en'
  return (
    <>
      <H1>{tool.name}</H1>
      <Lead>{en ? tool.descriptionEn : tool.description}</Lead>
      <Text color="fg.muted" fontSize="13px" mt="2">{t('docs.descNote')}</Text>
      <H2 icon={IconBolt}>{t('docs.callHeading')}</H2>
      <MethodBar method="tools/call" value={tool.name} tag={tool.readOnly ? t('docs.readOnlyBadge') : undefined} />
      <Text color="fg.muted" fontSize="14px" mt="2">{t('docs.callNote')}</Text>
      <H2 icon={IconCode} tone="string">{t('docs.requestHeading')}</H2>
      <CodeBlock
        label={t('docs.requestHeading')}
        tabs={[
          { id: 'req', label: t('docs.tabRequest'), code: requestJson(tool), lang: 'json' },
          { id: 'res', label: t('docs.tabResponse'), code: RESPONSE, lang: 'json' },
        ]}
      />
      <Text color="fg.muted" fontSize="14px" mt="2">{t('docs.responseNote')}</Text>
      <H2 icon={IconListDetails} tone="literal">{t('docs.argsHeading')}</H2>
      {tool.args.length === 0 ? (
        <Text color="fg.muted">{t('docs.argsNone')}</Text>
      ) : (
        <DocTable
          label={t('docs.argsHeading')}
          head={[t('docs.colParameter'), t('docs.colType'), t('docs.colRequired'), t('docs.colDescription')]}
          rows={tool.args.map((a) => ({
            key: a.name,
            cells: [
              <Chip key="n" tone="key">{a.name}</Chip>,
              <Chip key="t" tone="string">{a.type}</Chip>,
              a.required ? <Chip key="r" tone="literal">{t('docs.yes')}</Chip> : t('docs.no'),
              en ? a.descriptionEn : a.description,
            ],
          }))}
        />
      )}
    </>
  )
}
