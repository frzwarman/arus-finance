import { describe, expect, it } from 'vitest'
import { ROW, SOURCE, across, currentsOf, fall, lanesOf, water, type Spend } from '@/features/dashboard/flow'

const spent = (...totals: number[]): Spend[] =>
  totals.map((total, i) => ({ categoryId: `c${i}`, name: `Category ${i}`, total }))
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
const totalsOf = (income: number, spending: Spend[], most = 4) =>
  lanesOf(income, spending, most).lanes.map((l) => l.total)

describe('the lanes a month parts into', () => {
  it('names the largest, gathers the rest and ends with what was kept', () => {
    const { source, lanes } = lanesOf(100, spent(30, 20, 10, 5, 4, 3), 4)
    expect(source).toBe(100)
    expect(lanes.map((l) => [l.name, l.total])).toEqual([
      ['Category 0', 30], ['Category 1', 20], ['Category 2', 10], ['Category 3', 5], ['Everything else', 7], ['Kept', 28],
    ])
  })

  it('leaves a rest of one its own name', () => {
    expect(lanesOf(20, spent(5, 4, 3, 2, 1), 4).lanes.map((l) => l.name)).toEqual([
      'Category 0', 'Category 1', 'Category 2', 'Category 3', 'Category 4', 'Kept',
    ])
  })

  it('has no income: the river is what was spent, and nothing was kept', () => {
    expect(lanesOf(0, spent(3, 1), 4)).toMatchObject({ source: 4, lanes: [{ total: 3 }, { total: 1 }] })
  })

  it('ran over: the lanes add up to what went out, not to what came in', () => {
    const { source, lanes } = lanesOf(10, spent(9, 6), 4)
    expect(source).toBe(15)
    expect(lanes.map((l) => l.name)).toEqual(['Category 0', 'Category 1'])
  })

  it('has only income, or nothing at all', () => {
    expect(lanesOf(7, [], 4)).toEqual({ source: 7, lanes: [{ key: 'kept', name: 'Kept', total: 7 }] })
    expect(lanesOf(0, [], 4)).toEqual({ source: 0, lanes: [] })
  })
})

describe('the currents', () => {
  const months: [string, number[]][] = [
    ['a usual month', totalsOf(100, spent(30, 20, 10, 5, 4, 3))],
    ['one category', totalsOf(0, spent(42))],
    ['a deficit', totalsOf(10, spent(9, 6))],
    ['a speck beside a flood', totalsOf(1_000_000_000, spent(500))],
    ['a flood beside five specks', totalsOf(1_000_000, spent(5, 4, 3, 2, 1))],
  ]

  it.each(months)('touch at the source, part at the rows, and leave every row its words: %s', (_name, totals) => {
    const currents = currentsOf(totals)
    const water = sum(currents.map((c) => c.thick))
    expect(water).toBeLessThanOrEqual(SOURCE + 1e-9)

    let from = currents[0]!.from
    let bottom = 0
    let words = -Infinity
    for (const [i, c] of currents.entries()) {
      expect(c.thick / water).toBeCloseTo(totals[i]! / sum(totals))
      expect(c.from).toBeCloseTo(from)
      expect(c.to).toBeGreaterThan(bottom)
      const middle = c.to + c.thick / 2
      expect(middle - words).toBeGreaterThanOrEqual(ROW - 1e-9)
      from += c.thick
      bottom = c.to + c.thick
      words = middle
    }
    expect(bottom).toBeLessThan(100)
  })

  it('are as thick in one month as in another for the same money, around the same middle', () => {
    const [small, large] = [currentsOf([10, 10], 100), currentsOf([10, 90], 100)]
    expect(small[0]!.thick).toBeCloseTo(large[0]!.thick)
    const middle = (list: typeof small) => (list[0]!.from + list.at(-1)!.from + list.at(-1)!.thick) / 2
    expect(middle(small)).toBeCloseTo(middle(large))
  })

  it('are drawn with real numbers, and always with as many points, or one month could not turn into the next', () => {
    for (const course of [across, fall]) {
      const drawn = months.map(([, totals]) => water(course, [[currentsOf(totals)[0]!, 0, 1]]))
      for (const shape of drawn) {
        expect(shape).toMatch(/^polygon\((-?[\d.]+% -?[\d.]+%,?)+\)$/)
        expect(shape.split(',')).toHaveLength(drawn[0]!.split(',').length)
      }
    }
  })
})
