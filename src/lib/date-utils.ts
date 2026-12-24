/**
 * Date helpers for the week view.
 *
 * Weeks run Monday -> Sunday. All date math uses UTC to avoid timezone
 * drift — `scheduledDate` values are plain `YYYY-MM-DD` strings.
 */

import {
  formatDateString,
  parseDateString,
  todayString,
} from '~/services/recurrence'

/** Short weekday names, Monday-first. */
export const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** Full weekday names, Monday-first. */
export const WEEKDAY_LONG = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]

/** Short month names. */
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

/**
 * Return the Monday of the week containing `dateStr`.
 *
 * @param dateStr - Any date within the target week (YYYY-MM-DD).
 * @returns The Monday date string (YYYY-MM-DD).
 */
export function getWeekStart(dateStr: string): string {
  const date = parseDateString(dateStr)
  const day = date.getUTCDay() // 0 = Sunday, 1 = Monday, ...
  // Shift back to Monday: Sunday(0) -> -6, Monday(1) -> 0, ..., Saturday(6) -> -5
  const diff = day === 0 ? -6 : 1 - day
  date.setUTCDate(date.getUTCDate() + diff)
  return formatDateString(date)
}

/**
 * Return the 7 date strings (YYYY-MM-DD) for the week starting at `monday`.
 */
export function getWeekDays(monday: string): string[] {
  const days: string[] = []
  const date = parseDateString(monday)
  for (let i = 0; i < 7; i++) {
    days.push(formatDateString(date))
    date.setUTCDate(date.getUTCDate() + 1)
  }
  return days
}

/**
 * Return the days visible in the mobile week view.
 * ISO date strings compare chronologically, and today stays visible.
 */
export function filterPastDays(
  days: string[],
  today: string,
  showPastDays = false,
): string[] {
  return showPastDays ? days : days.filter((date) => date >= today)
}

/**
 * Shift a week start by `weeks` (positive = forward, negative = back).
 */
export function shiftWeek(monday: string, weeks: number): string {
  const date = parseDateString(monday)
  date.setUTCDate(date.getUTCDate() + weeks * 7)
  return formatDateString(date)
}

/**
 * Format a week range for display, e.g. `21 - 27 Dec 2026` or
 * `28 Dec 2026 - 3 Jan 2027` when the week spans months/years.
 */
export function formatWeekRange(monday: string): string {
  const days = getWeekDays(monday)
  const start = parseDateString(days[0])
  const end = parseDateString(days[6])

  const startDay = start.getUTCDate()
  const endDay = end.getUTCDate()
  const startMonth = MONTH_SHORT[start.getUTCMonth()]
  const endMonth = MONTH_SHORT[end.getUTCMonth()]
  const startYear = start.getUTCFullYear()
  const endYear = end.getUTCFullYear()

  if (startMonth === endMonth && startYear === endYear) {
    return `${startDay} - ${endDay} ${endMonth} ${endYear}`
  }
  if (startYear === endYear) {
    return `${startDay} ${startMonth} - ${endDay} ${endMonth} ${endYear}`
  }
  return `${startDay} ${startMonth} ${startYear} - ${endDay} ${endMonth} ${endYear}`
}

/**
 * Format a day number with leading zero, e.g. `04`.
 */
export function formatDayNumber(dateStr: string): string {
  const date = parseDateString(dateStr)
  return String(date.getUTCDate()).padStart(2, '0')
}

/**
 * Short label for a day column header, e.g. `Mon 21`.
 */
export function formatDayLabel(dateStr: string): string {
  const date = parseDateString(dateStr)
  const weekday = WEEKDAY_SHORT[(date.getUTCDay() + 6) % 7]
  return `${weekday} ${date.getUTCDate()}`
}

/** Today's date string (YYYY-MM-DD, UTC). */
export { todayString }
