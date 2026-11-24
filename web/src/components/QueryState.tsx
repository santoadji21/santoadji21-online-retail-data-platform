import { Alert, Button, Spinner, Stack, Text } from '@chakra-ui/react'
import type { ReactNode } from 'react'

interface Props {
  isLoading: boolean
  error: unknown
  isEmpty: boolean
  onRetry: () => void
  children: ReactNode
}

/** Status umum query: memuat, galat (Indonesia + Coba lagi), kosong, atau isi. Dipakai ulang halaman lain. */
export function QueryState({ isLoading, error, isEmpty, onRetry, children }: Props) {
  if (isLoading) {
    return (
      <Stack role="status" direction="row" align="center" py="6">
        <Spinner size="sm" />
        <Text>Memuat data…</Text>
      </Stack>
    )
  }
  if (error) {
    // Pesan galat mentah sengaja tidak ditampilkan (bisa memuat detail internal).
    return (
      <Alert.Root role="alert" status="error">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>Gagal memuat data</Alert.Title>
          <Alert.Description>Pastikan API berjalan, lalu coba lagi.</Alert.Description>
        </Alert.Content>
        <Button size="sm" onClick={onRetry}>
          Coba lagi
        </Button>
      </Alert.Root>
    )
  }
  if (isEmpty) return <Text color="fg.muted" py="6">Tidak ada data untuk filter ini.</Text>
  return <>{children}</>
}
