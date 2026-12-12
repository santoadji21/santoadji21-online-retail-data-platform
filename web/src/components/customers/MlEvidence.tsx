import { Box, chakra, Flex, Text } from '@chakra-ui/react'
import { useMemo, type ReactNode } from 'react'
import { useLocale, useT } from '../../i18n'
import type { ChurnOverview, ConfusionMatrix, CustomerClusters } from '../../gql/ml'
import { INSIGHT_COLOR_TOKENS, insightPaletteFromColors } from '../../lib/analyticsChart'
import { formatDecimal } from '../../lib/format'
import { buildCalibrationOption, buildRocOption, buildSilhouetteOption, buildValueSplitOption, buildWeightsOption } from '../../lib/mlChart'
import { useChartColors } from '../../lib/useChartColors'
import { AnalyticsChart } from '../analytics/AnalyticsChart'

// Grafik bukti model (PLAN 14.5): ROC, matriks kebingungan, kalibrasi, bobot fitur (churn); silhouette per k dan
// porsi pelanggan vs revenue (klaster). Data dari ops.model_runs lewat API; agregat saja.

const TOKENS = Object.values(INSIGHT_COLOR_TOKENS)
const NUM = { fontVariantNumeric: 'tabular-nums' } as const
const Th = chakra('th')
const Td = chakra('td')
const Table = chakra('table')
const card = { className: 'card', bg: 'bg.panel', borderRadius: 'xl', borderWidth: '1px', borderColor: 'border.subtle', p: '4', minW: '0' } as const

function usePalette() {
  const colors = useChartColors(TOKENS)
  return useMemo(() => insightPaletteFromColors(colors), [colors])
}

function ChartCard({ testId, title, note, children }: { testId: string; title: string; note: string; children: ReactNode }) {
  return (
    <Box data-testid={testId} {...card}>
      <Text fontWeight="semibold" color="fg.default">{title}</Text>
      <Text fontSize="13px" color="fg.muted" mt="1" mb="2">{note}</Text>
      {children}
    </Box>
  )
}

/** Matriks 2x2 sebagai tabel HTML (bisa dibaca pembaca layar); baris = kenyataan, kolom = prediksi. */
export function ConfusionTable({ cm, threshold }: { cm: ConfusionMatrix; threshold: number }) {
  const t = useT()
  const lang = useLocale()
  const n = (v: number) => formatDecimal(String(v), { decimals: 0, lang })
  const total = cm.truePositive + cm.falsePositive + cm.trueNegative + cm.falseNegative
  const cell = (testId: string, value: number, label: string, good: boolean) => (
    <Td data-testid={testId} p="3" borderRadius="lg" bg={good ? 'green.subtle' : 'red.subtle'} textAlign="center">
      <Text fontSize="xl" fontWeight="semibold" color={good ? 'green.fg' : 'red.fg'} style={NUM}>{n(value)}</Text>
      <Text fontSize="12px" color="fg.muted" style={NUM}>{label} · {total ? formatDecimal(String((value / total) * 100), { decimals: 1, lang }) : '0'}%</Text>
    </Td>
  )
  const head = { fontSize: '12px', fontWeight: 'medium', color: 'fg.muted', p: '2' } as const
  return (
    <ChartCard testId="ev-confusion" title={t('customers.ev.cm.title', { th: formatDecimal(String(threshold), { decimals: 2, lang }) })} note={t('customers.ev.cm.note')}>
      <Table w="full" style={{ borderCollapse: 'separate', borderSpacing: '6px' }}>
        <thead>
          <tr>
            <Th {...head} />
            <Th {...head} scope="col">{t('customers.ev.cm.predChurn')}</Th>
            <Th {...head} scope="col">{t('customers.ev.cm.predStay')}</Th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <Th {...head} scope="row" textAlign="left">{t('customers.ev.cm.actChurn')}</Th>
            {cell('cm-tp', cm.truePositive, t('customers.ev.cm.tp'), true)}
            {cell('cm-fn', cm.falseNegative, t('customers.ev.cm.fn'), false)}
          </tr>
          <tr>
            <Th {...head} scope="row" textAlign="left">{t('customers.ev.cm.actStay')}</Th>
            {cell('cm-fp', cm.falsePositive, t('customers.ev.cm.fp'), false)}
            {cell('cm-tn', cm.trueNegative, t('customers.ev.cm.tn'), true)}
          </tr>
        </tbody>
      </Table>
    </ChartCard>
  )
}

export function ChurnEvidence({ data }: { data: ChurnOverview }) {
  const t = useT()
  const lang = useLocale()
  const palette = usePalette()
  const roc = useMemo(() => buildRocOption(data.roc, data.auc, palette, lang), [data.roc, data.auc, palette, lang])
  const cal = useMemo(() => buildCalibrationOption(data.calibration, palette, lang), [data.calibration, palette, lang])
  const weights = useMemo(() => buildWeightsOption(data.featureWeights, palette, lang), [data.featureWeights, palette, lang])
  const has = data.roc.length > 0 || data.confusion || data.calibration.length > 0 || data.featureWeights.length > 0
  return (
    <Flex data-testid="churn-evidence" direction="column" gap="3">
      <div>
        <Text as="h3" fontSize="lg" fontWeight="semibold" color="fg.default">{t('customers.ev.title')}</Text>
        <Text fontSize="sm" color="fg.muted">{t('customers.ev.churnSub')}</Text>
      </div>
      {!has ? (
        <Text data-testid="churn-evidence-empty" color="fg.muted" fontSize="sm">{t('customers.ev.empty')}</Text>
      ) : (
        <Box display="grid" gap="3" gridTemplateColumns={{ base: '1fr', lg: 'repeat(2, 1fr)' }}>
          {data.roc.length > 0 && (
            <ChartCard testId="ev-roc" title={t('customers.ev.roc.title')} note={t('customers.ev.roc.note')}>
              <AnalyticsChart option={roc} ariaLabel={t('customers.ev.roc.label')} height={300} />
            </ChartCard>
          )}
          {data.confusion && <ConfusionTable cm={data.confusion} threshold={data.threshold} />}
          {data.calibration.length > 0 && (
            <ChartCard testId="ev-calibration" title={t('customers.ev.cal.title')} note={t('customers.ev.cal.note')}>
              <AnalyticsChart option={cal} ariaLabel={t('customers.ev.cal.label')} height={300} />
            </ChartCard>
          )}
          {data.featureWeights.length > 0 && (
            <ChartCard testId="ev-weights" title={t('customers.ev.w.title')} note={t('customers.ev.w.note')}>
              <AnalyticsChart option={weights} ariaLabel={t('customers.ev.w.label')} height={300} />
            </ChartCard>
          )}
        </Box>
      )}
    </Flex>
  )
}

export function ClusterEvidence({ data, label }: { data: CustomerClusters; label: (key: string) => string }) {
  const t = useT()
  const lang = useLocale()
  const palette = usePalette()
  const sil = useMemo(() => buildSilhouetteOption(data.silhouetteByK, data.k, palette, lang), [data.silhouetteByK, data.k, palette, lang])
  const split = useMemo(() => buildValueSplitOption(data.clusters, label, palette, lang), [data.clusters, label, palette, lang])
  return (
    <Flex data-testid="cluster-evidence" direction="column" gap="3">
      <div>
        <Text as="h3" fontSize="lg" fontWeight="semibold" color="fg.default">{t('customers.ev.title')}</Text>
        <Text fontSize="sm" color="fg.muted">{t('customers.ev.clusterSub', { k: data.k })}</Text>
      </div>
      <Box display="grid" gap="3" gridTemplateColumns={{ base: '1fr', lg: 'repeat(2, 1fr)' }}>
        {data.silhouetteByK.length > 0 ? (
          <ChartCard testId="ev-silhouette" title={t('customers.ev.sil.title', { k: data.k })} note={t('customers.ev.sil.note')}>
            <AnalyticsChart option={sil} ariaLabel={t('customers.ev.sil.label')} height={260} />
          </ChartCard>
        ) : (
          <Box {...card}>
            <Text data-testid="cluster-evidence-empty" color="fg.muted" fontSize="sm">{t('customers.ev.empty')}</Text>
          </Box>
        )}
        <ChartCard testId="ev-split" title={t('customers.ev.split.title')} note={t('customers.ev.split.note')}>
          <AnalyticsChart option={split} ariaLabel={t('customers.ev.split.label')} height={260} />
        </ChartCard>
      </Box>
    </Flex>
  )
}
