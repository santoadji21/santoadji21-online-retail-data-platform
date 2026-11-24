import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { chartColorVar, useChartColors } from './useChartColors'

const root = document.documentElement
afterEach(() => {
  root.removeAttribute('style')
  root.className = ''
})

describe('useChartColors', () => {
  it('nama token titik dipetakan ke variabel CSS Chakra', () => {
    expect(chartColorVar('bar.from')).toBe('--chakra-colors-bar-from')
    expect(chartColorVar('avgline')).toBe('--chakra-colors-avgline')
  })

  it('membaca nilai terselesaikan dari variabel CSS di elemen akar', () => {
    root.style.setProperty('--chakra-colors-bar-from', 'rgb(1, 2, 3)')
    const { result } = renderHook(() => useChartColors(['bar.from']))
    expect(result.current['bar.from']).toBe('rgb(1, 2, 3)')
  })

  it('nilai kosong jatuh ke cadangan netral dari token, bukan string kosong', () => {
    const { result } = renderHook(() => useChartColors(['bar.from']))
    expect(result.current['bar.from']).not.toBe('')
  })

  it('mengganti kelas mode gelap di documentElement memicu nilai baru', async () => {
    root.style.setProperty('--chakra-colors-bar-from', 'light-value')
    const { result } = renderHook(() => useChartColors(['bar.from']))
    expect(result.current['bar.from']).toBe('light-value')
    await act(async () => {
      root.style.setProperty('--chakra-colors-bar-from', 'dark-value')
      root.classList.add('dark')
      await Promise.resolve()
    })
    expect(result.current['bar.from']).toBe('dark-value')
  })
})
