import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/helpers'
import { Docs } from './Docs'

const mount = (path: string, lang: 'id' | 'en' = 'id') =>
  renderWithProviders(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="docs/*" element={<Docs />} />
      </Routes>
    </MemoryRouter>,
    lang,
  )

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Docs', () => {
  it('ringkasan konektor: judul, jumlah tool, dan grup; sidebar menandai halaman aktif', () => {
    mount('/docs/mcp')
    expect(screen.getByRole('heading', { level: 1, name: 'Konektor MCP' })).toBeInTheDocument()
    expect(screen.getByText(/^25 tool, satu resource glossary/)).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Navigasi dokumentasi' })
    expect(within(nav).getByRole('link', { name: 'Ringkasan' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Tentang produk' })).not.toHaveAttribute('aria-current')
    // grup: Ringkasan data 5 (termasuk search dan fetch untuk ChatGPT), Produk 4, Negara 6, Pelanggan 5, Analitik 2, Pipeline 3
    expect(screen.getAllByText('5 tool')).toHaveLength(2)
    expect(screen.getAllByText('3 tool')).toHaveLength(1)
    expect(screen.getByText('6 tool')).toBeInTheDocument()
  })

  it('halaman tool: panggilan, contoh permintaan JSON-RPC, dan tabel argumen', () => {
    mount('/docs/tools/get_top_countries')
    expect(screen.getByRole('heading', { level: 1, name: 'get_top_countries' })).toBeInTheDocument()
    expect(screen.getByText('tools/call')).toBeInTheDocument()
    expect(screen.getByText('read-only')).toBeInTheDocument()
    const panel = screen.getByRole('tabpanel')
    expect(panel.textContent).toContain('"method": "tools/call"')
    expect(panel.textContent).toContain('"name": "get_top_countries"')
    expect(panel.textContent).toContain('"metric": "customers"')
    const table = screen.getByRole('table', { name: 'Argumen' })
    expect(within(table).getByText('metric')).toBeInTheDocument()
    expect(within(table).getAllByText('tidak').length).toBeGreaterThan(0)
  })

  it('argumen wajib ditandai ya; tool tanpa argumen menampilkan keterangan', () => {
    mount('/docs/tools/get_country_profile')
    const row = screen.getByText('country').closest('tr') as HTMLElement
    expect(within(row).getByText('ya')).toBeInTheDocument()
    cleanup()
    mount('/docs/tools/get_rfm_segments')
    expect(screen.getByText('Tool ini tidak memakai argumen.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('tab respons menampilkan bentuk amplop; panah kanan memindahkan tab', async () => {
    mount('/docs/tools/get_kpis')
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((x) => x.textContent)).toEqual(['json', 'respons'])
    tabs[0].focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'respons' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel').textContent).toContain('"provenance"')
    expect(screen.getByRole('tabpanel').textContent).toContain('"currency": "GBP"')
  })

  it('sambungkan: alamat, tab token berisi header Authorization, tabel variabel', async () => {
    mount('/docs/connect')
    expect(screen.getByText('http://127.0.0.1:28091/mcp')).toBeInTheDocument()
    expect(screen.getByText('https://mcp-retail.catetin.ai<MCP_TUNNEL_PATH>')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Dengan token' }))
    expect(screen.getAllByRole('tabpanel')[0].textContent).toContain('Authorization: Bearer $MCP_TOKEN')
    await userEvent.click(screen.getByRole('tab', { name: 'stdio' }))
    expect(screen.getAllByRole('tabpanel')[0].textContent).toContain('"--transport"')
    expect(within(screen.getByRole('table', { name: 'Variabel .env' })).getByText('MCP_AUTH')).toBeInTheDocument()
  })

  it('sambungkan: per klien (Claude Code/Desktop, VS Code, Codex CLI, Gemini CLI) memakai alamat dan token yang sama', async () => {
    mount('/docs/connect')
    expect(screen.getByRole('heading', { name: 'Per klien' })).toBeInTheDocument()
    const panel = () => screen.getAllByRole('tabpanel')[1].textContent ?? ''
    expect(panel()).toContain('MCP_AUTH=none') // Claude Code tampil lebih dulu, tanpa token
    expect(panel()).not.toContain('Authorization')
    expect(panel()).toContain('http://127.0.0.1:28091/mcp')
    await userEvent.click(screen.getByRole('tab', { name: 'Claude Desktop' }))
    expect(panel()).toContain('"--transport"')
    await userEvent.click(screen.getByRole('tab', { name: 'VS Code' }))
    expect(panel()).toContain('"type": "http"')
    await userEvent.click(screen.getByRole('tab', { name: 'Codex CLI' }))
    expect(panel()).toContain('codex mcp add retail-bi --url')
    expect(panel()).not.toContain('token')
    await userEvent.click(screen.getByRole('tab', { name: 'Gemini CLI' }))
    expect(panel()).toContain('"httpUrl"')
    const status = within(screen.getByRole('table', { name: 'Status per klien' }))
    expect(status.getAllByText('Sudah dicoba')).toHaveLength(2) // Claude Code dan Codex CLI
    expect(status.getAllByText('Belum dicoba')).toHaveLength(3)
    expect(screen.getByRole('heading', { name: 'ChatGPT lewat URL publik, khusus demo' })).toBeInTheDocument()
    expect(screen.getAllByText(/https:\/\/mcp-retail\.catetin\.ai/).length).toBeGreaterThanOrEqual(1)
  })

  it('tombol salin menulis teks blok aktif ke clipboard dan memberi umpan balik', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    mount('/docs/tools/get_kpis')
    await userEvent.click(screen.getAllByRole('button', { name: 'Salin' })[1])
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0][0]).toContain('"name": "get_kpis"')
    expect(await screen.findByRole('button', { name: 'Tersalin' })).toBeInTheDocument()
  })

  it('tool yang tidak ada: pesan tidak ditemukan dan tautan kembali', () => {
    mount('/docs/tools/tidak_ada')
    expect(screen.getByText('Halaman dokumentasi tidak ditemukan.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Kembali ke ringkasan' })).toHaveAttribute('href', '/docs')
  })

  it('sidebar: grup aktif terbuka, grup lain bisa dibuka dan ditutup', async () => {
    mount('/docs/tools/get_top_countries')
    const nav = screen.getByRole('navigation', { name: 'Navigasi dokumentasi' })
    expect(within(nav).getByRole('link', { name: 'get_top_countries' })).toHaveAttribute('aria-current', 'page')
    const products = within(nav).getByRole('button', { name: 'Produk' })
    expect(products).toHaveAttribute('aria-expanded', 'false')
    expect(within(nav).queryByRole('link', { name: 'get_top_products' })).not.toBeInTheDocument()
    await userEvent.click(products)
    expect(within(nav).getByRole('link', { name: 'get_top_products' })).toBeInTheDocument()
    await userEvent.click(products)
    expect(within(nav).queryByRole('link', { name: 'get_top_products' })).not.toBeInTheDocument()
  })

  it('bahasa Inggris: judul, label, dan jamak', () => {
    mount('/docs/mcp', 'en')
    expect(screen.getByRole('navigation', { name: 'Documentation navigation' })).toBeInTheDocument()
    expect(screen.getByText(/^25 tools, one glossary resource/)).toBeInTheDocument()
    expect(screen.getAllByText('5 tools')).toHaveLength(2)
    expect(screen.getAllByText('3 tools')).toHaveLength(1)
    cleanup()
    mount('/docs/tools/get_top_countries', 'en')
    expect(screen.getByRole('table', { name: 'Arguments' })).toBeInTheDocument()
    // Deskripsi tool dan argumen diterjemahkan, bukan teks Indonesia dari server.
    expect(screen.getByText(/^Top countries by metric/)).toBeInTheDocument()
    expect(screen.queryByText(/^Negara teratas menurut metrik/)).not.toBeInTheDocument()
    expect(screen.getByText('number of countries 1 to 50 (default 5)')).toBeInTheDocument()
    expect(screen.getByText(/Translated from the server's description/)).toBeInTheDocument()
    cleanup()
    mount('/docs/tools/get_top_countries')
    expect(screen.getByText(/^Negara teratas menurut metrik/)).toBeInTheDocument()
    expect(screen.getByText('jumlah negara 1 sampai 50 (bawaan 5)')).toBeInTheDocument()
  })

  it('halaman awal adalah produk: halaman, angka nyata, dan bagian "Belum ada"', () => {
    mount('/docs')
    expect(screen.getByRole('heading', { level: 1, name: 'Online Retail II' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Tentang produk' })).toHaveAttribute('aria-current', 'page')
    const pages = screen.getByRole('table', { name: 'Yang bisa dilakukan' })
    for (const p of ['Produk', 'Overview', 'Analytics', 'Negara', 'Pipeline & DQ']) expect(within(pages).getByText(p)).toBeInTheDocument()
    expect(screen.getByText('£17.068.582,72')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Belum ada' })).toBeInTheDocument()
  })

  it('platform: enam tahap beralur, tabel teknologi, dan perintah menjalankan dapat disalin', () => {
    mount('/docs/platform')
    expect(screen.getByRole('heading', { level: 1, name: 'Yang kita bangun' })).toBeInTheDocument()
    const flow = screen.getAllByRole('list').find((l) => l.tagName === 'OL') as HTMLElement
    expect(within(flow).getAllByRole('listitem')).toHaveLength(6)
    expect(within(screen.getByRole('table', { name: 'Teknologi' })).getByText('PostgreSQL 16')).toBeInTheDocument()
    expect(screen.getByRole('tabpanel').textContent).toContain('make mcp-run')
  })

  it('data: alasan penolakan berjumlah 290.792 dan dua konsep waktu', () => {
    mount('/docs/data')
    const rows = within(screen.getByRole('table', { name: 'Aturan pembersihan' })).getAllByRole('row').slice(1)
    const sum = rows.reduce((n, r) => n + Number(within(r).getAllByRole('cell')[1].textContent!.replace(/\./g, '')), 0)
    expect(sum).toBe(290792)
    expect(screen.getByText('TR (Tahun Retail)')).toBeInTheDocument()
  })

  it('platform dan data dalam bahasa Inggris', () => {
    mount('/docs/platform', 'en')
    expect(screen.getByRole('heading', { level: 1, name: 'What we build' })).toBeInTheDocument()
    cleanup()
    mount('/docs/data', 'en')
    expect(screen.getByRole('heading', { level: 1, name: 'Data and definitions' })).toBeInTheDocument()
  })

  it('tombol sebelumnya/berikutnya: halaman pertama hanya berikutnya, tengah keduanya, terakhir hanya sebelumnya', () => {
    mount('/docs')
    let pager = screen.getByRole('navigation', { name: 'Navigasi halaman' })
    expect(within(pager).queryByText('Sebelumnya')).not.toBeInTheDocument()
    expect(within(pager).getByRole('link', { name: /Berikutnya.*Yang kita bangun/ })).toHaveAttribute('href', '/docs/platform')
    cleanup()
    mount('/docs/tools/get_kpis')
    pager = screen.getByRole('navigation', { name: 'Navigasi halaman' })
    expect(within(pager).getByRole('link', { name: /Sebelumnya.*get_data_coverage/ })).toHaveAttribute('href', '/docs/tools/get_data_coverage')
    expect(within(pager).getByRole('link', { name: /Berikutnya.*get_sales_trend/ })).toHaveAttribute('href', '/docs/tools/get_sales_trend')
    cleanup()
    mount('/docs/tools/get_rejects_by_reason')
    pager = screen.getByRole('navigation', { name: 'Navigasi halaman' })
    expect(within(pager).getByText('Sebelumnya')).toBeInTheDocument()
    expect(within(pager).queryByText('Berikutnya')).not.toBeInTheDocument()
  })

  it('klik Berikutnya pindah halaman dan sidebar ikut menandai halaman baru', async () => {
    mount('/docs')
    await userEvent.click(screen.getByRole('link', { name: /Berikutnya/ }))
    expect(screen.getByRole('heading', { level: 1, name: 'Yang kita bangun' })).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Navigasi dokumentasi' })
    expect(within(nav).getByRole('link', { name: 'Yang kita bangun' })).toHaveAttribute('aria-current', 'page')
  })

  it('pager berbahasa Inggris', () => {
    mount('/docs/connect', 'en')
    const pager = screen.getByRole('navigation', { name: 'Page navigation' })
    expect(within(pager).getByRole('link', { name: /Previous.*MCP|Previous.*Overview/ })).toHaveAttribute('href', '/docs/mcp')
    expect(within(pager).getByRole('link', { name: /Next.*get_data_coverage/ })).toBeInTheDocument()
  })

  it('tentang proyek: capstone, kelompok, anggota, dan tautan sumber dataset', () => {
    mount('/docs')
    expect(screen.getByText(/Capstone Project Advanced Data Engineer FSB/)).toBeInTheDocument()
    expect(screen.getByText(/Group 1 DE Advanced/)).toBeInTheDocument()
    for (const n of ['Aji', 'Fahmi', 'Nurochman', 'Farid']) expect(screen.getByText(n)).toBeInTheDocument()
    // kelompok dan anggota berada dalam satu kartu
    const card = screen.getByText(/Group 1 DE Advanced/).closest('div') as HTMLElement
    expect(within(card).getByText('Farid')).toBeInTheDocument()
    const src = screen.getByRole('link', { name: 'archive.ics.uci.edu/dataset/502/online+retail+ii' })
    expect(src).toHaveAttribute('href', 'https://archive.ics.uci.edu/dataset/502/online+retail+ii')
    expect(src).toHaveAttribute('rel', 'noopener noreferrer')
    cleanup()
    mount('/docs', 'en')
    expect(screen.getByRole('heading', { level: 2, name: 'About the project' })).toBeInTheDocument()
    expect(screen.getByText(/This is the Advanced Data Engineer FSB Capstone Project/)).toBeInTheDocument()
  })

  it('hierarki huruf: pada tabel angka NILAI yang tebal dan label reguler; pada tabel penjelasan istilah yang tebal', () => {
    mount('/docs')
    const nums = screen.getByRole('table', { name: 'Angka pada data asli' })
    const row = within(nums).getByText('Revenue total').closest('tr') as HTMLElement
    const [label, value] = within(row).getAllByRole('cell')
    expect(value).toHaveStyle({ fontWeight: '600' })
    expect(label).not.toHaveStyle({ fontWeight: '600' })
    cleanup()
    mount('/docs/data')
    const concepts = screen.getByRole('table', { name: 'Dua konsep waktu' })
    const crow = within(concepts).getByText('FY (fiscal year)').closest('tr') as HTMLElement
    const [term, meaning] = within(crow).getAllByRole('cell')
    expect(term).toHaveStyle({ fontWeight: '500' })
    expect(meaning).not.toHaveStyle({ fontWeight: '600' })
  })
})
