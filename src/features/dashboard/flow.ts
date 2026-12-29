/**
 * The arithmetic behind MonthFlow: how a month parts into lanes, and where
 * each current runs. Positions are percentages of the picture, so the same
 * currents fit a phone and a wide screen.
 */
export type Spend = { categoryId: string; name: string; total: number }

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0)

/**
 * The places a month's money went, largest first, then the rest, then what was
 * kept. They always add up to the source: what came in, or, in a month that
 * ran over, what was spent.
 */
export function lanesOf(income: number, spending: Spend[], most: number) {
  const out = sum(spending.map((s) => s.total))
  // A rest of one is not a rest: it keeps its own name.
  const named = spending.length === most + 1 ? spending : spending.slice(0, most)
  const rest = out - sum(named.map((s) => s.total))
  const lanes = named.map((s) => ({ key: s.categoryId, name: s.name, total: s.total }))
  if (rest > 0) lanes.push({ key: 'rest', name: 'Everything else', total: rest })
  if (income > out) lanes.push({ key: 'kept', name: 'Kept', total: income - out })
  return { source: Math.max(income, out), lanes }
}

/** How much of the height is water in a full month. */
export const SOURCE = 74
/** The height a row needs for its two lines of words, and the air a current keeps around it. */
export const ROW = 11.5
const AIR = 2

export type Current = { from: number; to: number; thick: number }

/**
 * One current per lane: touching at the source, apart at the rows. `full` is
 * the amount that fills the source, so months drawn with the same one compare.
 */
export function currentsOf(totals: number[], full = sum(totals)): Current[] {
  let depth = SOURCE
  const thick = (total: number) => (total / full) * depth
  const rows = () => totals.map((t) => Math.max(thick(t) + AIR, ROW))
  // Many small lanes beside a large one: the water gives way to the words.
  while (sum(rows()) > 100 && depth > 1) depth--
  const spare = (100 - sum(rows())) / totals.length
  let from = (SOURCE - thick(sum(totals))) / 2
  let top = 0
  return rows().map((least, i) => {
    const t = thick(totals[i]!)
    const row = least + spare
    const current = { from, to: top + (row - t) / 2, thick: t }
    from += t
    top += row
    return current
  })
}

type Point = [x: number, y: number]
type Course = (from: number, to: number) => [Point, Point, Point, Point]

/** The wide river starts this far above its rows, in a box that is that much taller. */
export const RISE = 30
const up = (y: number) => ((y + RISE) / (100 + RISE)) * 100

/**
 * Out of the band on the left, across the page: the first page on a wide
 * screen. It widens on its way, which leaves the corner below it to the words.
 */
export const across: Course = (from, to) => {
  const spring = from * 0.75 - RISE - 1
  return [[-1, up(spring)], [35, up(spring + 3)], [47, up(to)], [100, up(to)]]
}

/** Down out of whatever is above, each current bending off to its row. */
export const fall: Course = (from, to) => {
  const x = 88 - (from / SOURCE) * 88
  return [[x, -1], [x, to * 0.8], [x + (100 - x) * 0.12, to], [100, to]]
}

/** So many straight pieces make a bank. On a wide screen none is half a pixel off the curve. */
const PIECES = 32

/** The line a drop follows, `at` 0 on one bank and 1 on the other. */
function strand(course: Course, c: Current, at: number): Point[] {
  const [a, b, d, e] = course(c.from + c.thick * at, c.to + c.thick * at)
  return Array.from({ length: PIECES + 1 }, (_, i) => {
    const t = i / PIECES
    const s = 1 - t
    const mix = (k: 0 | 1) => s ** 3 * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * d[k] + t ** 3 * e[k]
    return [mix(0), mix(1)]
  })
}

/**
 * Water between two lines of a current, as a clip-path. The parts hang
 * together at the source, outside the picture. A month always has the same
 * number of points, so the browser can turn one into the next.
 */
export function water(course: Course, parts: [c: Current, a: number, b: number][]) {
  const points = parts.flatMap(([c, a, b]) => [...strand(course, c, a), ...strand(course, c, b).reverse()])
  return `polygon(${points.map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join()})`
}
