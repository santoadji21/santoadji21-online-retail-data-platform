import { describe, expect, it } from 'vitest'
import { buildYearView, weekCoverage } from './calendarData'

describe('calendarData', () => {
  it('batas TR 2009-2011 pola 4-5-4', () => {
    const b = (y: number) => { const { fy } = buildYearView(y, '4-5-4'); return [fy.start, fy.end, fy.weeks] }
    expect(b(2009)).toEqual(['2009-02-01', '2010-01-30', 52])
    expect(b(2010)).toEqual(['2010-01-31', '2011-01-29', 52])
    expect(b(2011)).toEqual(['2011-01-30', '2012-01-28', 52])
  })
  it('minggu per periode: 4,5,4 diulang; pola lain mengikuti', () => {
    const w = (p: '4-5-4' | '4-4-5' | '5-4-4') => buildYearView(2010, p).periods.map((x) => x.weeks.length)
    expect(w('4-5-4')).toEqual([4, 5, 4, 4, 5, 4, 4, 5, 4, 4, 5, 4])
    expect(w('4-4-5').slice(0, 3)).toEqual([4, 4, 5])
    expect(w('5-4-4').slice(0, 3)).toEqual([5, 4, 4])
    const all = buildYearView(2010, '4-5-4').periods.flatMap((x) => x.weeks.map((k) => k.week))
    expect(all).toEqual(Array.from({ length: 52 }, (_, i) => i + 1))
  })
  it('penanda tanpa data dan parsial di sekitar 2009-12-01', () => {
    expect(weekCoverage('2009-11-22', '2009-11-28')).toBe('none')
    expect(weekCoverage('2009-11-29', '2009-12-05')).toBe('partial') // 2009-12-01 hari Selasa
    expect(weekCoverage('2009-12-06', '2009-12-12')).toBe('full')
    const rows = buildYearView(2009, '4-5-4').periods.flatMap((p) => p.weeks)
    expect(rows.find((r) => r.start === '2009-11-29')?.coverage).toBe('partial')
    expect(rows.find((r) => r.start === '2009-11-22')?.coverage).toBe('none')
  })
  it('penanda di sekitar 2011-12-09', () => {
    expect(weekCoverage('2011-11-27', '2011-12-03')).toBe('full')
    expect(weekCoverage('2011-12-04', '2011-12-10')).toBe('partial') // 2011-12-09 Jumat
    expect(weekCoverage('2011-12-11', '2011-12-17')).toBe('none')
    const rows = buildYearView(2011, '4-5-4').periods.flatMap((p) => p.weeks)
    expect(rows.find((r) => r.start === '2011-12-04')?.coverage).toBe('partial')
    expect(rows.find((r) => r.start === '2011-12-11')?.coverage).toBe('none')
  })
})
