import { describe, expect, it } from 'vitest'
import { budgetState } from '@/features/budgets/state'

describe('budgetState', () => {
  it('is over only once spending passes the limit, never by rounding', () => {
    expect(budgetState(80_000, 80_000)).toBe('close')
    expect(budgetState(79_600, 80_000)).toBe('close') // 99.5% used: not over
    expect(budgetState(80_001, 80_000)).toBe('over')
  })

  it('is close from 80% of the limit', () => {
    expect(budgetState(64_000, 80_000)).toBe('close')
    expect(budgetState(63_999, 80_000)).toBe('ok')
  })

  it('treats a zero limit with no spending as fine', () => {
    expect(budgetState(0, 0)).toBe('ok')
  })
})
