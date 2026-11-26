import { Box, Flex, Grid, Heading, Text, VisuallyHidden } from '@chakra-ui/react'
import { IconAlertTriangle, IconCheck, IconLoader2, IconQuestionMark } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { useT } from '../../i18n'
import { count, formatDuration, formatTime, statusStyle, type RunGroup } from '../../lib/pipeline'
import { pct1 } from '../../lib/money'

const NUM = { fontVariantNumeric: 'tabular-nums' } as const

/** Satu bidang kecil (label di atas, nilai di bawah). Label dan nilai tetap terbaca sebagai "Label: nilai" oleh pembaca layar dan tes. */
function Field({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <Box data-testid={testId} minW="0">
      <Text fontSize="12px" opacity={0.82}>{label}<VisuallyHidden>: </VisuallyHidden></Text>
      <Text fontSize="15px" fontWeight="semibold" mt="0.5" style={NUM}>{children}</Text>
    </Box>
  )
}

/**
 * Lencana status di atas latar gradien: panel dengan teks berwarna status dan ikon. Bila status turunan bukan RUNNING tetapi
 * ada task lain yang masih berjalan (mis. FAILED dan masih berjalan), akhiran "sedang berjalan" ditulis setelah label.
 */
function HeroStatus({ status, running }: { status: string; running: boolean }) {
  const t = useT()
  const s = statusStyle(status)
  const tone = status === 'SUCCESS' ? 'delta.up.fg' : status === 'FAILED' ? 'delta.down.fg' : status === 'RUNNING' ? 'accent.fg' : 'fg.muted'
  const Icon = status === 'SUCCESS' ? IconCheck : status === 'FAILED' ? IconAlertTriangle : status === 'RUNNING' ? IconLoader2 : IconQuestionMark
  return (
    <Text as="p" display="inline-flex" alignItems="center" gap="1.5" px="3" py="1" borderRadius="pill" bg="bg.panel" color={tone} fontSize="12px" fontWeight="semibold" flexShrink={0} m="0">
      <Icon size={13} stroke={3} aria-hidden="true" />
      <span>{s.label}{status === 'RUNNING' ? ` (${t('common.running')})` : ''}</span>
      {running && status !== 'RUNNING' ? ` ${t('pipeline.runningSuffix')}` : ''}
    </Text>
  )
}

/** Kartu "run terbaru": id run, status, waktu mulai/selesai, durasi, task terakhir, dan rentang waktu dengan percobaan ulang. */
export function LatestRunCard({ run }: { run: RunGroup }) {
  const t = useT()
  const running = run.running
  const duration = formatDuration(run.startedAt, run.finishedAt)
  return (
    <Flex
      direction="column"
      justify="space-between"
      gap="5"
      flex="2 1 520px"
      minW="0"
      p={{ base: '5', md: '6' }}
      borderRadius="card"
      color={{ base: 'accent.contrast', _dark: 'fg.default' }}
      bgGradient="to-br"
      gradientFrom={{ base: 'accent.solid', _dark: 'tint.accent' }}
      gradientTo={{ base: 'accent.fg', _dark: 'bg.panel' }}
      boxShadow="card"
      aria-label={t('pipeline.latestRunSection')}
      as="section"
    >
      <Flex justify="space-between" align="flex-start" gap="3" wrap="wrap">
        <Box minW="0">
          <Heading as="h2" fontSize="14px" fontWeight="medium" opacity={0.85}>{t('pipeline.latestRunHeading')}</Heading>
          <Text as="b" display="block" fontSize="xl" fontWeight="semibold" mt="1" wordBreak="break-all">{run.runId}</Text>
        </Box>
        <HeroStatus status={run.status} running={running} />
      </Flex>
      {run.status === 'FAILED' && run.failedTasks.length > 0 && <Text fontSize="sm" fontWeight="semibold">{t('pipeline.failedTasks', { tasks: run.failedTasks.join(', ') })}</Text>}
      <Grid gap="4" templateColumns="repeat(auto-fit, minmax(130px, 1fr))">
        <Field label={t('pipeline.labelStarted')}>{formatTime(run.startedAt)}</Field>
        <Field label={t('pipeline.labelFinished')} testId="finished">{running ? t('pipeline.running') : formatTime(run.finishedAt)}</Field>
        <Field label={t('pipeline.labelDuration')}>{duration ?? '–'}</Field>
        <Field label={t('pipeline.labelLastTask')}>{run.lastTask}</Field>
      </Grid>
      <Box fontSize="13px" opacity={0.9}>
        {duration && (
          <Text data-testid="span">
            {t('pipeline.span', { duration, rows: t.n('pipeline.taskRows', run.taskRows), retries: t.n('pipeline.retries', run.retries) })}
          </Text>
        )}
        {run.incomplete && <Text>{t('pipeline.incompleteNote')}</Text>}
      </Box>
    </Flex>
  )
}

/** Kartu "ringkasan baris": raw besar, batang processed vs rejected, dan legenda dengan persen. null bila run tidak punya angka rekonsiliasi. */
export function RowSummaryCard({ run }: { run: RunGroup }) {
  const t = useT()
  const s = run.summary
  const pct = (v: number) => (s && s.raw > 0 ? pct1((v / s.raw) * 100) : '–')
  return (
    <Flex
      as="section"
      aria-label={t('pipeline.rowsHeading')}
      data-testid="recon-summary"
      direction="column"
      justify="space-between"
      gap="4"
      flex="1 1 340px"
      minW="0"
      p={{ base: '5', md: '6' }}
      borderRadius="card"
      bg="bg.panel"
      boxShadow="card"
    >
      <Flex justify="space-between" align="baseline" gap="2">
        <Heading as="h2" fontSize="lg" fontWeight="semibold" color="fg.default">{t('pipeline.rowsHeading')}</Heading>
        <Text fontSize="12px" color="fg.muted">{t('pipeline.rowsLatest')}</Text>
      </Flex>
      {s ? (
        <>
          <VisuallyHidden>
            {t('pipeline.summary', { value: t('pipeline.reconValue', { raw: count(s.raw), processed: count(s.processed), rejected: count(s.rejected) }) })}
          </VisuallyHidden>
          <Box aria-hidden="true">
            <Text fontSize="12px" color="fg.muted">{t('pipeline.rawLabel')}</Text>
            <Text fontSize="3xl" fontWeight="semibold" letterSpacing="-0.02em" color="fg.default" style={NUM}>{count(s.raw)}</Text>
          </Box>
          <Flex aria-hidden="true" gap="1" h="14px">
            <Box borderRadius="8px" bg="accent.solid" style={{ flex: s.processed }} />
            <Box borderRadius="8px" bg="rfm.attention" style={{ flex: s.rejected }} />
          </Flex>
          <Flex aria-hidden="true" justify="space-between" gap="3" style={NUM}>
            <Box>
              <Flex align="center" gap="1.5" fontSize="12px" color="fg.muted"><Box as="i" w="2" h="2" borderRadius="full" bg="accent.solid" />{t('pipeline.processedLabel')} · {pct(s.processed)}</Flex>
              <Text fontSize="lg" fontWeight="semibold" color="fg.default">{count(s.processed)}</Text>
            </Box>
            <Box textAlign="right">
              <Flex align="center" justify="flex-end" gap="1.5" fontSize="12px" color="fg.muted"><Box as="i" w="2" h="2" borderRadius="full" bg="rfm.attention" />{t('pipeline.rejectedLabel')} · {pct(s.rejected)}</Flex>
              <Text fontSize="lg" fontWeight="semibold" color="fg.default">{count(s.rejected)}</Text>
            </Box>
          </Flex>
        </>
      ) : (
        <Text color="fg.muted">{t('pipeline.na')}</Text>
      )}
    </Flex>
  )
}
