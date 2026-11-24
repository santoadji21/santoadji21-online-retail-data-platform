import { Alert, Button } from '@chakra-ui/react'
import { Component, type ReactNode } from 'react'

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
    return (
      <Alert.Root role="alert" status="error">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>{this.props.title ?? 'Terjadi kesalahan pada halaman'}</Alert.Title>
          <Alert.Description>Muat ulang bagian ini dengan menekan Coba lagi.</Alert.Description>
        </Alert.Content>
        <Button size="sm" onClick={this.reset}>
          Coba lagi
        </Button>
      </Alert.Root>
    )
  }
}
