import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 25173, strictPort: true },
  // make web-tunnel: build memakai VITE_API_URL=/query (satu origin), preview meneruskan /query ke API BI lokal,
  // jadi dashboard yang dibuka lewat tunnel tidak perlu menjangkau 127.0.0.1:28090 di mesin pengunjung.
  preview: {
    host: '127.0.0.1',
    port: 25173,
    strictPort: true,
    proxy: { '/query': `http://127.0.0.1:${process.env.BI_API_PORT || '28090'}` },
  },
  test: { environment: 'jsdom', globals: true, setupFiles: ['./src/test-setup.ts'] },
})
