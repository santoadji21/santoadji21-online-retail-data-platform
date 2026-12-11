import { chakra, Text } from '@chakra-ui/react'
import { IconFileTypePdf } from '@tabler/icons-react'
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useKpisQuery } from '../gql/hooks'
import { useLocale, useT } from '../i18n'
import { baseMeta } from '../lib/export/adapters/common'
import { downloadBlob } from '../lib/export/download'
import { buildFilename } from '../lib/export/filename'
import { useFiltersStore } from '../state/filters'

/** Tombol di bilah filter: seluruh halaman (isi <main>, termasuk grafik) diunduh sebagai PDF gambar. Satu tombol untuk satu halaman, bukan per kartu. */
export function PageSnapshotButton() {
  const t = useT()
  const lang = useLocale()
  const { from, to, countries } = useFiltersStore(useShallow((s) => ({ from: s.from, to: s.to, countries: s.countries })))
  const kpis = useKpisQuery({})
  const dataFrom = kpis.data?.kpis.dataFrom
  const dataTo = kpis.data?.kpis.dataTo
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function run() {
    const main = document.querySelector<HTMLElement>('main')
    if (!main) return
    setBusy(true)
    setFailed(false)
    try {
      const title = main.querySelector('h1')?.textContent?.trim() || t('export.pageTitleFallback')
      const labels = { page: (n: number, total: number) => t('export.pageOf', { n, total }) }
      // snapdom dimuat dinamis; tidak masuk chunk utama.
      const { snapshotPdfBlob } = await import('../lib/export/snapshotPdf')
      const blob = await snapshotPdfBlob(main, { title, meta: baseMeta({ lang, from, to, countries, dataFrom, dataTo }), lang, labels })
      downloadBlob(blob, `${buildFilename(`halaman-${title}`, from ?? dataFrom, to ?? dataTo)}.pdf`)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <chakra.button
        type="button"
        data-testid="page-snapshot"
        disabled={busy}
        onClick={() => void run()}
        aria-label={t('export.pageButton')}
        title={t('export.pageButton')}
        display="inline-flex"
        alignItems="center"
        gap="2"
        px="3"
        h="9"
        bg="bg.panel"
        color="fg.default"
        borderRadius="chip"
        boxShadow="soft"
        fontSize="13px"
        cursor="pointer"
        _hover={{ bg: 'accent.subtle' }}
        _disabled={{ opacity: 0.5, cursor: 'wait' }}
        _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' }}
      >
        <IconFileTypePdf size={16} stroke={1.8} aria-hidden="true" />
        {busy ? t('export.busy') : t('export.pageButtonShort')}
      </chakra.button>
      {failed && (
        <Text role="alert" fontSize="13px" color="delta.down.fg">
          {t('export.failed')}
        </Text>
      )}
    </>
  )
}
