import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { renderWithProviders } from '../test/helpers'
import { Calendar } from './Calendar'

afterEach(cleanup)
const ui = <MemoryRouter><Calendar /></MemoryRouter>

describe('halaman Kalender', () => {
  it('id: judul, ringkasan TR 2010, 12 periode, 4-5-4', () => {
    renderWithProviders(ui)
    expect(screen.getByRole('heading', { level: 1, name: 'Kalender' })).toBeInTheDocument()
    expect(screen.getByTestId('sum-weeks')).toHaveTextContent('52 minggu')
    expect(screen.getByTestId('sum-pattern')).toHaveTextContent('4-5-4')
    expect(screen.getByTestId('sum-start')).toHaveTextContent('31 Januari 2010')
    expect(screen.getByTestId('sum-end')).toHaveTextContent('29 Januari 2011')
    for (let i = 0; i < 12; i++) expect(screen.getByTestId(`period-${i}`)).toBeInTheDocument()
    const counts = [0, 1, 2].map((i) => within(screen.getByTestId(`period-${i}`)).getAllByRole('listitem').length)
    expect(counts).toEqual([4, 5, 4])
    expect(screen.getByRole('heading', { level: 3, name: 'Periode 1: Februari' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Periode 4: Mei' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'TR vs FY' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /dokumentasi data/ })).toHaveAttribute('href', '/docs/data')
  })

  it('ganti tahun dan pola mengubah ringkasan; TR 2009 dan 2011 menandai batas data', async () => {
    const user = userEvent.setup()
    renderWithProviders(ui)
    await user.click(screen.getByRole('button', { name: 'TR 2009' }))
    expect(screen.getByTestId('sum-start')).toHaveTextContent('1 Februari 2009')
    expect(screen.getByTestId('sum-end')).toHaveTextContent('30 Januari 2010')
    expect(screen.getAllByTestId('badge-none').length).toBeGreaterThan(0)
    expect(screen.getAllByTestId('badge-partial')).toHaveLength(1)
    const full = document.querySelectorAll('[data-coverage="full"]')
    expect(full.length).toBeGreaterThan(0)
    full.forEach((el) => expect(el.querySelector('[data-testid^="badge-"]')).toBeNull())
    await user.click(screen.getByRole('button', { name: 'TR 2011' }))
    expect(screen.getByTestId('sum-end')).toHaveTextContent('28 Januari 2012')
    expect(screen.getAllByTestId('badge-partial')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: '4-4-5' }))
    expect(screen.getByTestId('sum-pattern')).toHaveTextContent('4-4-5')
    expect(within(screen.getByTestId('period-2')).getAllByRole('listitem').length).toBe(5)
  })

  it('en: teks Inggris', async () => {
    renderWithProviders(ui, 'en')
    expect(screen.getByRole('heading', { level: 1, name: 'Calendar' })).toBeInTheDocument()
    expect(screen.getByTestId('sum-weeks')).toHaveTextContent('52 weeks')
    expect(screen.getByRole('button', { name: 'RY 2010' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'RY vs FY' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Period 4: May' })).toBeInTheDocument()
    expect(screen.getByTestId('bounds-note')).toHaveTextContent('December 1, 2009')
  })

  it('tanpa warna literal di berkas milik halaman', () => {
    const lit = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/
    for (const f of ['pages/Calendar.tsx', 'components/calendar/YearPeriods.tsx', 'components/calendar/calendarData.ts']) {
      expect(readFileSync(join(process.cwd(), 'src', f), 'utf8')).not.toMatch(lit)
    }
  })
})
