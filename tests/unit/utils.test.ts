import { describe, expect, it } from 'vitest'
import { cn } from '@/lib/utils'

describe('cn', () => {
  it('lets a later custom radius or shadow replace an earlier one', () => {
    expect(cn('rounded-md', 'rounded-card')).toBe('rounded-card')
    expect(cn('rounded-full', 'rounded-tile')).toBe('rounded-tile')
    expect(cn('shadow-sm', 'shadow-pop')).toBe('shadow-pop')
  })
})
