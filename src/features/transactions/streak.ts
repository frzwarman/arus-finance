import { addDays, type IsoDate } from '@/lib/dates'

/**
 * Days in a row with at least one transaction, counted back from today. A
 * streak that reached yesterday is still alive today until the day is over,
 * so nobody loses it at breakfast.
 */
export function loggingStreak(
  days: Iterable<IsoDate>,
  today: IsoDate,
): { length: number; loggedToday: boolean } {
  const logged = new Set(days)
  const loggedToday = logged.has(today)
  let day = loggedToday ? today : addDays(today, -1)
  let length = 0
  while (logged.has(day)) {
    length++
    day = addDays(day, -1)
  }
  return { length, loggedToday }
}

const MILESTONES: Record<number, string> = {
  3: 'Three days of knowing exactly where your money went.',
  7: 'A full week. That is a habit forming.',
  14: 'Two weeks straight. Impressive.',
  30: 'A whole month of logging. Legend.',
  60: 'Sixty days. Nothing gets past you.',
  100: 'One hundred days in a row. Absolute flow.',
}

/**
 * Whether adding a transaction on `added` deserves a celebration: day one of
 * a streak after a quiet spell, or a streak landing exactly on a milestone.
 * Only the change counts, so a second entry for the same day stays quiet.
 * `before` covers a recent window only, so day one never claims to be the
 * first transaction ever.
 */
export function celebrationFor(
  before: IsoDate[],
  added: IsoDate,
  today: IsoDate,
): { title: string; body: string } | null {
  const previous = loggingStreak(before, today).length
  const next = loggingStreak([...before, added], today).length
  if (next <= previous) return null
  if (before.length === 0 && next === 1) {
    return { title: 'Day one', body: 'A new streak starts here. Log something tomorrow to keep it going.' }
  }
  const body = MILESTONES[next]
  return body ? { title: `${next} days in a row`, body } : null
}
