import { describe, it, expect } from 'vitest'
import {
  filterPastDays,
  getWeekStart,
  getWeekDays,
  shiftWeek,
  formatWeekRange,
  formatDayNumber,
  formatDayLabel,
} from '~/lib/date-utils'

describe('getWeekStart', () => {
  it('returns the same day for a Monday', () => {
    expect(getWeekStart('2026-12-21')).toBe('2026-12-21')
  })

  it('returns the preceding Monday for a Sunday', () => {
    expect(getWeekStart('2026-12-27')).toBe('2026-12-21')
  })

  it('returns the preceding Monday for a Wednesday', () => {
    expect(getWeekStart('2026-12-23')).toBe('2026-12-21')
  })

  it('handles year boundary (Jan 1 2027 is a Friday)', () => {
    expect(getWeekStart('2027-01-01')).toBe('2026-12-28')
  })
})

describe('getWeekDays', () => {
  it('returns 7 consecutive days starting from Monday', () => {
    const days = getWeekDays('2026-12-21')
    expect(days).toHaveLength(7)
    expect(days[0]).toBe('2026-12-21')
    expect(days[6]).toBe('2026-12-27')
  })

  it('handles month boundary', () => {
    const days = getWeekDays('2026-12-28')
    expect(days[0]).toBe('2026-12-28')
    expect(days[6]).toBe('2027-01-03')
  })
})

describe('filterPastDays', () => {
  const currentWeek = getWeekDays('2026-12-21')

  it('hides days before today in the current week', () => {
    expect(filterPastDays(currentWeek, '2026-12-23')).toEqual(
      currentWeek.slice(2),
    )
  })

  it('shows all 7 days in a future week', () => {
    const futureWeek = getWeekDays('2026-12-28')
    expect(filterPastDays(futureWeek, '2026-12-23')).toEqual(futureWeek)
    expect(filterPastDays(futureWeek, '2026-12-23')).toHaveLength(7)
  })

  it('reveals all 7 days when showPastDays is true', () => {
    expect(filterPastDays(currentWeek, '2026-12-23', true)).toEqual(
      currentWeek,
    )
    expect(filterPastDays(currentWeek, '2026-12-23', true)).toHaveLength(7)
  })
})

describe('shiftWeek', () => {
  it('shifts forward by one week', () => {
    expect(shiftWeek('2026-12-21', 1)).toBe('2026-12-28')
  })

  it('shifts backward by one week', () => {
    expect(shiftWeek('2026-12-21', -1)).toBe('2026-12-14')
  })

  it('shifts by multiple weeks', () => {
    expect(shiftWeek('2026-12-21', 2)).toBe('2027-01-04')
  })
})

describe('formatWeekRange', () => {
  it('formats a week within one month', () => {
    expect(formatWeekRange('2026-12-21')).toBe('21 - 27 Dec 2026')
  })

  it('formats a week spanning two months in the same year', () => {
    // Nov 30 2026 is a Monday; week spans Nov 2026 - Dec 2026
    expect(formatWeekRange('2026-11-30')).toBe('30 Nov - 6 Dec 2026')
  })

  it('formats a week spanning two years', () => {
    expect(formatWeekRange('2026-12-28')).toBe('28 Dec 2026 - 3 Jan 2027')
  })
})

describe('formatDayNumber', () => {
  it('pads single-digit days with a leading zero', () => {
    expect(formatDayNumber('2027-01-04')).toBe('04')
  })

  it('leaves double-digit days as-is', () => {
    expect(formatDayNumber('2026-12-21')).toBe('21')
  })
})

describe('formatDayLabel', () => {
  it('formats a Monday', () => {
    expect(formatDayLabel('2026-12-21')).toBe('Mon 21')
  })

  it('formats a Sunday', () => {
    expect(formatDayLabel('2026-12-27')).toBe('Sun 27')
  })
})
