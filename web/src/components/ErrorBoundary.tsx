import { Alert, Button } from '@chakra-ui/react'
import { Component, type ReactNode } from 'react'
import { useT } from '../i18n'

interface Props {
  children: ReactNode
  /** Pesan judul; default umum. */
  title?: string
  /** Dipanggil saat "Coba lagi" ditekan, sebelum anak dirender ulang. */
  onReset?: () => void
}

/** Menangkap galat render (mis. chunk lazy gagal dimuat) supaya halaman tidak kosong. */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  reset = () => {
    this.props.onReset?.()
    this.setState({ failed: false })
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <Fallback title={this.props.title} onReset={this.reset} />
  }
}

function Fallback({ title, onReset }: { title?: string; onReset: () => void }) {
  const t = useT()
  return (
    <Alert.Root role="alert" status="error">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{title ?? t('common.boundaryTitle')}</Alert.Title>
        <Alert.Description>{t('common.boundaryHint')}</Alert.Description>
      </Alert.Content>
      <Button size="sm" onClick={onReset}>
        {t('common.retry')}
      </Button>
    </Alert.Root>
  )
}
