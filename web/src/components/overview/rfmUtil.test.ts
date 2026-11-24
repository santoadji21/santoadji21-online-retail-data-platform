import { afterEach, describe, expect, it } from 'vitest'
import { t, useLangStore } from '../../i18n'
import { activeSharePct, segmentLook } from './rfmUtil'

afterEach(() => useLangStore.getState().setLang('id'))

describe('rfmUtil', () => {
  it('segmentLook: label id tanpa t, label en dengan t, segmen tak dikenal apa adanya', () => {
    expect(segmentLook('At Risk').label).toBe('Berisiko')
    expect(segmentLook('At Risk', (k) => t('en', k)).label).toBe('At risk')
    expect(segmentLook('Mystery', (k) => t('en', k)).label).toBe('Mystery')
  })
  it('activeSharePct mengikuti pemisah desimal bahasa aktif', () => {
    expect(activeSharePct(1n, 3n).text).toBe('33,3%')
    useLangStore.getState().setLang('en')
    expect(activeSharePct(1n, 3n).text).toBe('33.3%')
  })
})
