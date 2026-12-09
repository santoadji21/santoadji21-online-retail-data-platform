import { afterEach, describe, expect, it } from 'vitest'
import { COLOR_MODE_STORAGE_KEY, useColorModeStore } from './colorMode'

afterEach(() => {
  useColorModeStore.setState({ mode: 'light' })
})

describe('colorMode', () => {
  it('toggle mengganti mode, menerapkan kelas dark dan color-scheme di elemen akar', () => {
    useColorModeStore.getState().setMode('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    useColorModeStore.getState().toggle()
    expect(useColorModeStore.getState().mode).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(document.documentElement.style.colorScheme).toBe('dark')
    useColorModeStore.getState().toggle()
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(document.documentElement.style.colorScheme).toBe('light')
  })
  it('nilai tidak valid diabaikan', () => {
    useColorModeStore.getState().setMode('light')
    useColorModeStore.getState().setMode('ungu' as never)
    expect(useColorModeStore.getState().mode).toBe('light')
  })
  it('tersimpan di localStorage tanpa parameter URL', () => {
    useColorModeStore.getState().setMode('dark')
    expect(JSON.parse(localStorage.getItem(COLOR_MODE_STORAGE_KEY)!).state.mode).toBe('dark')
    expect(location.search).not.toMatch(/dark|mode/)
  })
})
