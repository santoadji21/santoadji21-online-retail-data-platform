import { describe, expect, it } from 'vitest'
import { NAV_GROUPS, activeGroup, matchesTab } from './nav'

describe('navigasi bertingkat', () => {
  it('empat kelompok dengan id unik dan tiap tab punya rute unik', () => {
    expect(NAV_GROUPS.map((g) => g.id)).toEqual(['dashboard', 'explore', 'data', 'docs'])
    const routes = NAV_GROUPS.flatMap((g) => g.tabs.map((t) => t.to))
    expect(new Set(routes).size).toBe(routes.length)
  })
  it('tab "/" hanya cocok persis; tab lain juga cocok untuk anak rutenya', () => {
    const [overview, analytics] = NAV_GROUPS[0].tabs
    expect(matchesTab('/', overview)).toBe(true)
    expect(matchesTab('/analytics', overview)).toBe(false)
    expect(matchesTab('/analytics', analytics)).toBe(true)
    expect(matchesTab('/analytics/', analytics)).toBe(true)
    expect(matchesTab('/analyticsx', analytics)).toBe(false)
    expect(matchesTab('/docs/tools/get_kpis', NAV_GROUPS[3].tabs[0])).toBe(true)
  })
  it('activeGroup memetakan rute ke kelompoknya; rute asing tidak punya kelompok', () => {
    expect(activeGroup('/')?.id).toBe('dashboard')
    expect(activeGroup('/analytics')?.id).toBe('dashboard')
    expect(activeGroup('/products')?.id).toBe('explore')
    expect(activeGroup('/countries')?.id).toBe('explore')
    expect(activeGroup('/customers')?.id).toBe('explore')
    expect(activeGroup('/catalog')?.id).toBe('data')
    expect(activeGroup('/calendar')?.id).toBe('data')
    expect(activeGroup('/pipeline')?.id).toBe('data')
    expect(activeGroup('/docs/connect')?.id).toBe('docs')
    expect(activeGroup('/tidak-ada')).toBeUndefined()
  })
})
