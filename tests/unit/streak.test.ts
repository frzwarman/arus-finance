import { describe, expect, it } from 'vitest'
import { celebrationFor, loggingStreak } from '@/features/transactions/streak'

const TODAY = '2026-10-13'

describe('loggingStreak', () => {
  it('is zero with nothing logged', () => {
    expect(loggingStreak([], TODAY)).toEqual({ length: 0, loggedToday: false })
  })

  it('counts back from today', () => {
    expect(loggingStreak(['2026-10-13', '2026-10-12', '2026-10-11'], TODAY)).toEqual({
      length: 3,
      loggedToday: true,
    })
  })

  it('stays alive through today until the day is over', () => {
    expect(loggingStreak(['2026-10-12', '2026-10-11'], TODAY)).toEqual({ length: 2, loggedToday: false })
  })

  it('stops at the first missing day, across a month boundary', () => {
    expect(loggingStreak(['2026-10-01', '2026-09-30', '2026-09-28'], '2026-10-01').length).toBe(2)
  })

  it('is broken once a whole day is missed', () => {
    expect(loggingStreak(['2026-10-11', '2026-10-10'], TODAY).length).toBe(0)
  })
})

describe('celebrationFor', () => {
  it('celebrates the day a streak reaches a milestone', () => {
    expect(celebrationFor(['2026-10-12', '2026-10-11'], '2026-10-13', TODAY)?.title).toBe('3 days in a row')
  })

  it('stays quiet when the day was already counted, or the streak is not a milestone', () => {
    expect(celebrationFor(['2026-10-13', '2026-10-12', '2026-10-11'], '2026-10-13', TODAY)).toBeNull()
    expect(celebrationFor(['2026-10-12'], '2026-10-13', TODAY)).toBeNull()
  })

  it('marks day one when nothing has been logged lately, without claiming it is the first ever', () => {
    expect(celebrationFor([], '2026-10-13', TODAY)?.title).toBe('Day one')
  })

  it('stays quiet for a backdated first entry that starts no streak', () => {
    expect(celebrationFor([], '2026-09-01', TODAY)).toBeNull()
  })

  it('ignores a backdated entry that does not touch the streak', () => {
    expect(celebrationFor(['2026-10-13'], '2026-09-01', TODAY)).toBeNull()
  })
})
