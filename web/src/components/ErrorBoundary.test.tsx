import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/helpers'
import { ErrorBoundary } from './ErrorBoundary'

afterEach(cleanup)

describe('ErrorBoundary', () => {
  it('menangkap galat render: pesan Indonesia dan Coba lagi mereset', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let broken = true
    const Child = () => {
      if (broken) throw new Error('rahasia internal')
      return <p>pulih</p>
    }
    renderWithProviders(
      <ErrorBoundary>
        <Child />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Terjadi kesalahan')
    expect(screen.queryByText(/rahasia internal/)).not.toBeInTheDocument()
    broken = false
    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }))
    expect(screen.getByText('pulih')).toBeInTheDocument()
  })
})
