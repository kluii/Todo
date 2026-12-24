/**
 * Recurrence rule math for repeating tasks.
 *
 * Given a task's current `scheduledDate` (YYYY-MM-DD) and its
 * `recurrenceRule`, compute the next valid occurrence date.
 *
 * Rules:
 * - `daily`   — every calendar day.
 * - `weekdays` — Monday through Friday only (skips Saturday and Sunday).
 * - `weekly`  — same weekday, 7 days later.
 * - `monthly` — same day-of-month in the next month, clamped to the last
 *               day of that month when the source day overflows
 *               (e.g. Jan 31 -> Feb 28/29, Mar 31 -> Apr 30).
 */

import type { RecurrenceRule } from '~/types/todo'

/** Parse a YYYY-MM-DD string into a UTC Date (midnight). */
export function parseDateString(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

/** Format a Date as YYYY-MM-DD (UTC). */
export function formatDateString(date: Date): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Return the last day of the month for the given year and month (1-indexed). */
function daysInMonth(year: number, month: number): number {
  // Day 0 of the next month is the last day of this month.
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/**
 * Compute the next occurrence date for a recurring task.
 *
 * @param currentDate - The task's current scheduled date (YYYY-MM-DD).
 * @param rule - The recurrence rule.
 * @returns The next scheduled date (YYYY-MM-DD).
 *
 * @example
 *   nextOccurrence('2025-01-15', 'daily')    // '2025-01-16'
 *   nextOccurrence('2025-01-17', 'weekdays') // '2025-01-20' (Fri -> Mon)
 *   nextOccurrence('2025-01-15', 'weekly')   // '2025-01-22'
 *   nextOccurrence('2025-01-31', 'monthly')  // '2025-02-28'
 */
export function nextOccurrence(
  currentDate: string,
  rule: RecurrenceRule,
): string {
  const date = parseDateString(currentDate)

  switch (rule) {
    case 'daily': {
      date.setUTCDate(date.getUTCDate() + 1)
      return formatDateString(date)
    }

    case 'weekdays': {
      // Advance at least one day, then skip weekends.
      do {
        date.setUTCDate(date.getUTCDate() + 1)
      } while (date.getUTCDay() === 0 || date.getUTCDay() === 6)
      return formatDateString(date)
    }

    case 'weekly': {
      date.setUTCDate(date.getUTCDate() + 7)
      return formatDateString(date)
    }

    case 'monthly': {
      const year = date.getUTCFullYear()
      const month = date.getUTCMonth() // 0-indexed
      const day = date.getUTCDate()

      // Move to the same day in the next month.
      const nextMonth = month + 1
      const nextYear = nextMonth > 11 ? year + 1 : year
      const normalizedMonth = nextMonth > 11 ? 0 : nextMonth

      // Clamp to the last day of the target month if the day overflows.
      const maxDay = daysInMonth(nextYear, normalizedMonth + 1)
      const clampedDay = Math.min(day, maxDay)

      return formatDateString(
        new Date(Date.UTC(nextYear, normalizedMonth, clampedDay)),
      )
    }
  }
}

/** Validate a date string is in YYYY-MM-DD format and represents a real date. */
export function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = parseDateString(value)
  return !isNaN(date.getTime()) && formatDateString(date) === value
}

/** Return today's date as YYYY-MM-DD (UTC). */
export function todayString(): string {
  return formatDateString(new Date())
}
