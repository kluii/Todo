import { describe, it, expect } from 'vitest'
import {
  nextOccurrence,
  parseDateString,
  formatDateString,
  isValidDateString,
  todayString,
} from '~/services/recurrence'

describe('recurrence', () => {
  describe('parseDateString / formatDateString', () => {
    it('round-trips valid dates', () => {
      const cases = ['2025-01-01', '2025-12-31', '2024-02-29', '2025-06-15']
      for (const c of cases) {
        expect(formatDateString(parseDateString(c))).toBe(c)
      }
    })
  })

  describe('isValidDateString', () => {
    it('accepts valid YYYY-MM-DD dates', () => {
      expect(isValidDateString('2025-01-15')).toBe(true)
      expect(isValidDateString('2024-02-29')).toBe(true) // leap year
      expect(isValidDateString('2025-12-31')).toBe(true)
    })

    it('rejects invalid formats', () => {
      expect(isValidDateString('2025-1-15')).toBe(false)
      expect(isValidDateString('15-01-2025')).toBe(false)
      expect(isValidDateString('2025/01/15')).toBe(false)
      expect(isValidDateString('')).toBe(false)
      expect(isValidDateString('not-a-date')).toBe(false)
    })

    it('rejects impossible dates', () => {
      expect(isValidDateString('2025-02-30')).toBe(false)
      expect(isValidDateString('2025-13-01')).toBe(false)
      expect(isValidDateString('2025-00-01')).toBe(false)
      expect(isValidDateString('2023-02-29')).toBe(false) // not a leap year
    })
  })

  describe('todayString', () => {
    it('returns a valid YYYY-MM-DD date', () => {
      expect(isValidDateString(todayString())).toBe(true)
    })
  })

  describe('nextOccurrence — daily', () => {
    it('advances by one day', () => {
      expect(nextOccurrence('2025-01-15', 'daily')).toBe('2025-01-16')
      expect(nextOccurrence('2025-12-31', 'daily')).toBe('2026-01-01')
      expect(nextOccurrence('2024-02-28', 'daily')).toBe('2024-02-29')
    })
  })

  describe('nextOccurrence — weekdays', () => {
    it('advances to the next weekday', () => {
      // Wednesday -> Thursday
      expect(nextOccurrence('2025-01-15', 'weekdays')).toBe('2025-01-16')
      // Thursday -> Friday
      expect(nextOccurrence('2025-01-16', 'weekdays')).toBe('2025-01-17')
    })

    it('skips Saturday and Sunday', () => {
      // Friday 2025-01-17 -> Monday 2025-01-20
      expect(nextOccurrence('2025-01-17', 'weekdays')).toBe('2025-01-20')
      // Saturday 2025-01-18 -> Monday 2025-01-20
      expect(nextOccurrence('2025-01-18', 'weekdays')).toBe('2025-01-20')
      // Sunday 2025-01-19 -> Monday 2025-01-20
      expect(nextOccurrence('2025-01-19', 'weekdays')).toBe('2025-01-20')
    })
  })

  describe('nextOccurrence — weekly', () => {
    it('advances by 7 days', () => {
      expect(nextOccurrence('2025-01-15', 'weekly')).toBe('2025-01-22')
      expect(nextOccurrence('2025-12-25', 'weekly')).toBe('2026-01-01')
    })

    it('preserves the weekday', () => {
      const from = parseDateString('2025-01-15') // Wednesday
      const to = parseDateString(nextOccurrence('2025-01-15', 'weekly'))
      expect(to.getUTCDay()).toBe(from.getUTCDay())
    })
  })

  describe('nextOccurrence — monthly', () => {
    it('advances to the same day next month', () => {
      expect(nextOccurrence('2025-01-15', 'monthly')).toBe('2025-02-15')
      expect(nextOccurrence('2025-06-15', 'monthly')).toBe('2025-07-15')
    })

    it('handles year boundary', () => {
      expect(nextOccurrence('2025-12-15', 'monthly')).toBe('2026-01-15')
    })

    it('clamps to month-end when the day overflows', () => {
      // Jan 31 -> Feb 28 (non-leap year)
      expect(nextOccurrence('2025-01-31', 'monthly')).toBe('2025-02-28')
      // Jan 31 -> Feb 29 (leap year)
      expect(nextOccurrence('2024-01-31', 'monthly')).toBe('2024-02-29')
      // Mar 31 -> Apr 30
      expect(nextOccurrence('2025-03-31', 'monthly')).toBe('2025-04-30')
      // Dec 31 -> Jan 31 (no clamping needed)
      expect(nextOccurrence('2025-12-31', 'monthly')).toBe('2026-01-31')
      // May 31 -> Jun 30
      expect(nextOccurrence('2025-05-31', 'monthly')).toBe('2025-06-30')
    })

    it('clamps Jan 30 to Feb 28 (non-leap)', () => {
      expect(nextOccurrence('2025-01-30', 'monthly')).toBe('2025-02-28')
    })

    it('does not clamp when the day fits in the target month', () => {
      expect(nextOccurrence('2025-01-28', 'monthly')).toBe('2025-02-28')
      expect(nextOccurrence('2025-04-30', 'monthly')).toBe('2025-05-30')
    })
  })
})
