import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { Providers } from './app/providers'
import './state/filters' // memulai sinkron filter <-> URL
import './state/colorMode' // menerapkan mode warna tersimpan sebelum render pertama

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Providers>
      <App />
    </Providers>
  </StrictMode>,
)
