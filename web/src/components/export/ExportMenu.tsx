import { Box, chakra, Menu, Portal, Text } from '@chakra-ui/react'
import { IconChevronDown, IconDownload } from '@tabler/icons-react'
import { useState } from 'react'
import { useLocale, useT } from '../../i18n'
import { csvBlob } from '../../lib/export/csv'
import { downloadBlob } from '../../lib/export/download'
import { pdfBlob } from '../../lib/export/pdf'
import type { ExportTable } from '../../lib/export/types'
import { xlsxBlob } from '../../lib/export/xlsx'

type Format = 'csv' | 'xlsx' | 'pdf' | 'pdfView'
const FORMATS: readonly Format[] = ['csv', 'xlsx', 'pdf', 'pdfView']

interface Props {
  /** Membuat tabel saat dipilih (bukan saat render), supaya data terbaru yang diekspor. null = belum ada data. */
  getTable: () => ExportTable | null
  disabled?: boolean
  /** Elemen yang ditangkap untuk "PDF (tampilan halaman)"; bawaan <main>. Kembalikan null untuk menyembunyikan pilihan ini. */
  getSnapshotElement?: () => HTMLElement | null
}

/** Menu Ekspor: CSV, Excel, dan PDF. Pustaka Excel dan PDF baru dimuat saat dipilih. */
export function ExportMenu({ getTable, disabled, getSnapshotElement = () => document.querySelector<HTMLElement>('main') }: Props) {
  const t = useT()
  const lang = useLocale()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function run(format: Format) {
    const table = getTable()
    if (!table) return
    setBusy(true)
    setFailed(false)
    try {
      const labels = { page: (n: number, total: number) => t('export.pageOf', { n, total }) }
      if (format === 'pdfView') {
        const el = getSnapshotElement()
        if (!el) throw new Error('elemen tampilan tidak ditemukan')
        // snapdom (gambar halaman) dimuat dinamis; tidak masuk chunk utama.
        const { snapshotPdfBlob } = await import('../../lib/export/snapshotPdf')
        downloadBlob(await snapshotPdfBlob(el, { title: table.title, meta: table.meta, lang, labels }), `${table.filename}-tampilan.pdf`)
        return
      }
      const blob = format === 'csv' ? csvBlob(table) : format === 'xlsx' ? await xlsxBlob(table) : await pdfBlob(table, { lang, labels })
      downloadBlob(blob, `${table.filename}.${format === 'pdf' ? 'pdf' : format}`)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Box display="inline-flex" alignItems="center" gap="2">
      <Menu.Root onSelect={(e) => void run(e.value as Format)} positioning={{ placement: 'bottom-end' }}>
        <Menu.Trigger asChild>
          <chakra.button
            type="button"
            disabled={disabled || busy}
            aria-label={t('export.buttonLabel')}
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
            _disabled={{ opacity: 0.5, cursor: 'not-allowed' }}
            _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' }}
          >
            <IconDownload size={15} stroke={1.8} aria-hidden="true" />
            {busy ? t('export.busy') : t('export.button')}
            <IconChevronDown size={14} stroke={1.8} aria-hidden="true" />
          </chakra.button>
        </Menu.Trigger>
        <Portal>
          <Menu.Positioner>
            <Menu.Content bg="bg.panel" color="fg.default" borderWidth="1px" borderColor="border.subtle" borderRadius="chip" boxShadow="pop" minW="40">
              {FORMATS.map((f) => (
                <Menu.Item key={f} value={f} cursor="pointer" fontSize="13px">
                  {t(`export.${f}`)}
                </Menu.Item>
              ))}
            </Menu.Content>
          </Menu.Positioner>
        </Portal>
      </Menu.Root>
      {failed && (
        <Text role="alert" fontSize="13px" color="delta.down.fg">
          {t('export.failed')}
        </Text>
      )}
    </Box>
  )
}
