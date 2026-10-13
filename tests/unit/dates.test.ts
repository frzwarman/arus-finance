import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  endOfMonth,
  formatMonth,
  isIsoDate,
  isoMonth,
  monthRange,
  startOfMonth,
  todayInJakarta,
} from '@/lib/dates'

describe('todayInJakarta', () => {
  it('uses the Jakarta calendar day, not the host machine s', () => {
    // 2025-03-09T22:00Z is already 10 March in Jakarta (UTC+7).
    expect(todayInJakarta(new Date('2025-03-09T22:00:00Z'))).toBe('2025-03-10')
    // ...and 2025-03-09T16:59Z is still 9 March there.
    expect(todayInJakarta(new Date('2025-03-09T16:59:00Z'))).toBe('2025-03-09')
  })
})

describe('isoMonth', () => {
  it('pads the month so it round-trips through startOfMonth', () => {
    expect(isoMonth(2026, 3)).toBe('2026-03-01')
    expect(isoMonth(2026, 12)).toBe('2026-12-01')
    expect(startOfMonth(isoMonth(2026, 9))).toBe(isoMonth(2026, 9))
  })
})

describe('month boundaries', () => {
  it('finds the first and last day', () => {
    expect(startOfMonth('2025-03-17')).toBe('2025-03-01')
    expect(endOfMonth('2025-03-17')).toBe('2025-03-31')
    expect(endOfMonth('2025-04-02')).toBe('2025-04-30')
  })

  it('handles February in leap and common years', () => {
    expect(endOfMonth('2024-02-05')).toBe('2024-02-29')
    expect(endOfMonth('2025-02-05')).toBe('2025-02-28')
    expect(endOfMonth('2100-02-05')).toBe('2100-02-28')
  })

  it('produces inclusive ranges', () => {
    expect(monthRange('2025-03-17')).toEqual({ from: '2025-03-01', to: '2025-03-31' })
  })
})

describe('addDays', () => {
  it('steps across month, year and leap-day boundaries', () => {
    expect(addDays('2026-10-13', -1)).toBe('2026-10-12')
    expect(addDays('2026-10-01', -1)).toBe('2026-09-30')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29')
    expect(addDays('2025-02-28', 1)).toBe('2025-03-01')
  })
})

describe('addMonths', () => {
  it('steps forwards and backwards', () => {
    expect(addMonths('2025-03-01', 1)).toBe('2025-04-01')
    expect(addMonths('2025-03-01', -1)).toBe('2025-02-01')
  })

  it('crosses year boundaries', () => {
    expect(addMonths('2025-12-01', 1)).toBe('2026-01-01')
    expect(addMonths('2025-01-01', -1)).toBe('2024-12-01')
  })

  it('clamps the day rather than rolling over', () => {
    expect(addMonths('2025-01-31', 1)).toBe('2025-02-28')
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29')
  })
})

describe('formatMonth', () => {
  it('does not drift a day backwards for western timezones', () => {
    expect(formatMonth('2025-03-01')).toBe('Maret 2025')
    expect(formatMonth('2025-01-01')).toBe('Januari 2025')
  })
})

describe('isIsoDate', () => {
  it('accepts real dates and rejects impossible ones', () => {
    expect(isIsoDate('2025-03-17')).toBe(true)
    expect(isIsoDate('2024-02-29')).toBe(true)
    expect(isIsoDate('2025-02-29')).toBe(false)
    expect(isIsoDate('2025-13-01')).toBe(false)
    expect(isIsoDate('2025-00-10')).toBe(false)
    expect(isIsoDate('17/03/2025')).toBe(false)
    expect(isIsoDate('')).toBe(false)
  })
})
