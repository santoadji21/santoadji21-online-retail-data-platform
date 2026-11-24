import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ChakraProvider, defaultSystem } from '@chakra-ui/react'
import { describe, expect, it } from 'vitest'
import { App } from './App'

describe('shell', () => {
  it('menampilkan hanya navigasi Overview dan Pipeline & DQ', () => {
    render(
      <ChakraProvider value={defaultSystem}>
        <MemoryRouter>
          <App />
        </MemoryRouter>
      </ChakraProvider>,
    )
    const links = screen.getAllByRole('link').map((a) => a.textContent)
    expect(links).toEqual(['Overview', 'Pipeline & DQ'])
  })
})
