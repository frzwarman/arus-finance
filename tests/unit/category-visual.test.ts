import { Bus, Coffee, Coins, Tag } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import { categoryVisual } from '@/features/categories/visual'

const base = { name: 'Transport', kind: 'expense' as const, icon: 'bus', color: null }

describe('categoryVisual', () => {
  it('draws a seeded category with its own icon and tone', () => {
    expect(categoryVisual(base)).toEqual({ icon: Bus, tone: 'sky', color: null })
  })

  it('falls back by kind when the category has no known icon', () => {
    expect(categoryVisual({ ...base, icon: null }).icon).toBe(Tag)
    expect(categoryVisual({ ...base, kind: 'income', icon: 'no-such-icon' }).icon).toBe(Coins)
  })

  it('gives an unknown category the same tone every time, and different names spread out', () => {
    const tone = (name: string) => categoryVisual({ ...base, name, icon: null }).tone
    expect(tone('Ngopi')).toBe(tone('Ngopi'))
    const tones = new Set(['Ngopi', 'Laundry', 'Pets', 'Gifts', 'Rent', 'Gym'].map(tone))
    expect(tones.size).toBeGreaterThan(2)
  })

  it('draws any icon from the picker, while "tag" stays the kind default', () => {
    expect(categoryVisual({ ...base, icon: 'coffee' }).icon).toBe(Coffee)
    expect(categoryVisual({ ...base, kind: 'income', icon: 'tag' }).icon).toBe(Coins)
  })

  it('ignores icon names that only exist on plain objects', () => {
    expect(categoryVisual({ ...base, icon: 'constructor' }).icon).toBe(Tag)
  })

  it('keeps a colour the person chose', () => {
    expect(categoryVisual({ ...base, color: '#d97706' }).color).toBe('#d97706')
  })
})
