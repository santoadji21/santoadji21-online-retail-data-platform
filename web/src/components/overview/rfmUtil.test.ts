import { afterEach, describe, expect, it } from 'vitest'
import { useLangStore } from '../../i18n'
import { colorVar } from '../../lib/tokenVar'
import { activeSharePct, segmentColor } from './rfmUtil'

afterEach(() => useLangStore.getState().setLang('id'))

describe('rfmUtil', () => {
  it('segmentColor: token segmen dikenal, bg.subtle untuk segmen tak dikenal', () => {
    expect(segmentColor('At Risk')).toBe(colorVar('rfm.atRisk'))
    expect(segmentColor('Mystery')).toBe(colorVar('bg.subtle'))
  })
  it('activeSharePct mengikuti pemisah desimal bahasa aktif', () => {
    expect(activeSharePct(1n, 3n).text).toBe('33,3%')
    useLangStore.getState().setLang('en')
    expect(activeSharePct(1n, 3n).text).toBe('33.3%')
  })
})
