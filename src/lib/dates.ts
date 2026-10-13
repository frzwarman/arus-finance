/**
 * Date handling for Arus.
 *
 * Transaction dates are date-only (`YYYY-MM-DD`) and carry no timezone: a
 * purchase on 3 March is on 3 March regardless of where it is read. Audit
 * timestamps are UTC instants and are formatted for display only.
 *
 * "Today" and month boundaries are resolved in Asia/Jakarta so that someone in
 * Jakarta adding a transaction at 7am does not get yesterday's date.
 */
export const REPORTING_TIME_ZONE = 'Asia/Jakarta'

export type IsoDate = string // YYYY-MM-DD

const isoParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: REPORTING_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** The current date in Asia/Jakarta, as YYYY-MM-DD. */
export function todayInJakarta(now: Date = new Date()): IsoDate {
  return isoParts.format(now)
}

/** The first day of a month given as a year and a 1-based month. */
export function isoMonth(year: number, month: number): IsoDate {
  return `${year}-${String(month).padStart(2, '0')}-01`
}

/** The first day of the month containing `date`. */
export function startOfMonth(date: IsoDate): IsoDate {
  return `${date.slice(0, 7)}-01`
}

/** The last day of the month containing `date`, leap years included. */
export function endOfMonth(date: IsoDate): IsoDate {
  const [year, month] = splitIso(date)
  // Day 0 of the next month is the last day of this one.
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${date.slice(0, 7)}-${String(last).padStart(2, '0')}`
}

/** Inclusive [from, to] bounds covering the month containing `date`. */
export function monthRange(date: IsoDate): { from: IsoDate; to: IsoDate } {
  return { from: startOfMonth(date), to: endOfMonth(date) }
}

/** Shifts by whole days; UTC arithmetic, so no DST or timezone can move it. */
export function addDays(date: IsoDate, delta: number): IsoDate {
  const [year, month, day] = splitIso(date)
  return new Date(Date.UTC(year, month - 1, day + delta)).toISOString().slice(0, 10)
}

/** Shifts by whole months, clamping the day (31 Jan -> 28 Feb). */
export function addMonths(date: IsoDate, delta: number): IsoDate {
  const [year, month, day] = splitIso(date)
  const target = new Date(Date.UTC(year, month - 1 + delta, 1))
  const targetYear = target.getUTCFullYear()
  const targetMonth = target.getUTCMonth() + 1
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate()
  return [
    String(targetYear).padStart(4, '0'),
    String(targetMonth).padStart(2, '0'),
    String(Math.min(day, lastDay)).padStart(2, '0'),
  ].join('-')
}

const monthLabel = new Intl.DateTimeFormat('id-ID', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
const dayLabel = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})
const dayShortLabel = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})
const stampLabel = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: REPORTING_TIME_ZONE,
})

/** "Maret 2025" */
export function formatMonth(date: IsoDate): string {
  return monthLabel.format(asUtc(date))
}

/** "5 Mar 2025" */
export function formatDate(date: IsoDate): string {
  return dayLabel.format(asUtc(date))
}

/** "5 Mar" */
export function formatDayShort(date: IsoDate): string {
  return dayShortLabel.format(asUtc(date))
}

/** Renders a UTC audit timestamp in Jakarta local time. */
export function formatTimestamp(value: string): string {
  return stampLabel.format(new Date(value))
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = splitIso(value)
  if (month < 1 || month > 12) return false
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return day >= 1 && day <= lastDay
}

/**
 * Parses a date-only string as UTC midnight. Using the local constructor here
 * would shift the day for anyone west of Greenwich.
 */
function asUtc(date: IsoDate): Date {
  const [year, month, day] = splitIso(date)
  return new Date(Date.UTC(year, month - 1, day))
}

function splitIso(date: IsoDate): [number, number, number] {
  const [year = '0', month = '1', day = '1'] = date.split('-')
  return [Number(year), Number(month), Number(day)]
}
