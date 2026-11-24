import { Alert, Button, Spinner, Stack, Text } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { useT } from '../i18n'

interface Props {
  isLoading: boolean
  error: unknown
  isEmpty: boolean
  onRetry: () => void
  children: ReactNode
}

/** Status umum query: memuat, galat (Indonesia + Coba lagi), kosong, atau isi. Dipakai ulang halaman lain. */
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
    // Pesan galat mentah sengaja tidak ditampilkan (bisa memuat detail internal).
    return (
      <Alert.Root role="alert" status="error">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>{t('common.errorTitle')}</Alert.Title>
          <Alert.Description>{t('common.errorHint')}</Alert.Description>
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
