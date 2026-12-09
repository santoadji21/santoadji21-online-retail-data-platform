import { Alert, Button, Spinner, Stack, Text } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { useT } from '../i18n'
import { errorMessageKey } from '../lib/errors'

interface Props {
  isLoading: boolean
  error: unknown
  isEmpty: boolean
  onRetry: () => void
  children: ReactNode
}

/** Status umum query: memuat, galat (pesan terlokalisasi per kode + Coba lagi), kosong, atau isi. Dipakai ulang halaman lain. */
export function QueryState({ isLoading, error, isEmpty, onRetry, children }: Props) {
  const t = useT()
  if (isLoading) {
    return (
      <Stack role="status" direction="row" align="center" py="6">
        <Spinner size="sm" />
        <Text>{t('common.loading')}</Text>
      </Stack>
    )
  }
  if (error) {
    // Pesan galat mentah sengaja tidak ditampilkan (bisa memuat detail internal); dipetakan lewat extensions.code.
    const key = errorMessageKey(error)
    // Petunjuk "pastikan API berjalan" hanya masuk akal untuk kegagalan jaringan, bukan galat server (INTERNAL, dll.).
    const showHint = key === 'errors.network'
    return (
      <Alert.Root role="alert" status="error">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>{t('common.errorTitle')}</Alert.Title>
          <Alert.Description>{showHint ? `${t(key)}. ${t('common.errorHint')}` : t(key)}</Alert.Description>
        </Alert.Content>
        <Button size="sm" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      </Alert.Root>
    )
  }
  if (isEmpty) return <Text color="fg.muted" py="6">{t('common.empty')}</Text>
  return <>{children}</>
}
