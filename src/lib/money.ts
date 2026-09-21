/**
 * Money handling for Arus.
 *
 * Every amount in this app is a whole number of rupiah held in a JS `number`
 * that is guaranteed to be a safe integer. There is no floating-point
 * arithmetic anywhere in the money path: the database stores bigint, and
 * aggregates arrive as decimal strings which are parsed through `toMoney`.
 */

/**
 * Rp 1 quadrillion, matching the `app.money_amount` domain in the database.
 * Comfortably beyond any personal ledger, and well inside 2^53-1 so that sums
 * survive the trip through JSON.
 */
export const MAX_AMOUNT = 1_000_000_000_000_000

export class MoneyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MoneyError'
  }
}

/**
 * Parses a value that came back from Postgres. bigint columns arrive as JSON
 * numbers and `sum()` results arrive as decimal strings; both are validated
 * here rather than trusted. Anything outside the safe-integer range throws
 * loudly instead of silently losing precision.
 */
export function toMoney(value: string | number | bigint | null | undefined): number {
  if (value === null || value === undefined) return 0

  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new MoneyError(`Unsafe money value from the database: ${value}`)
    }
    return value
  }

  const text = typeof value === 'bigint' ? value.toString() : value.trim()
  if (!/^-?\d+$/.test(text)) {
    throw new MoneyError(`Malformed money value from the database: ${JSON.stringify(value)}`)
  }

  const parsed = BigInt(text)
  if (parsed > BigInt(Number.MAX_SAFE_INTEGER) || parsed < BigInt(-Number.MAX_SAFE_INTEGER)) {
    throw new MoneyError(`Money value exceeds the safe integer range: ${text}`)
  }
  return Number(parsed)
}

export type AmountParse =
  | { ok: true; value: number }
  | { ok: false; error: string }

/**
 * Parses what a person typed into an amount field.
 *
 * The shape is *validated before anything is stripped*, so this never degrades
 * into "delete every character I don't like and hope". Indonesian grouping
 * (1.000.000) is accepted because that is what the formatter produces; a
 * decimal comma is only accepted with zero cents, since rupiah are whole.
 */
export function parseAmountInput(raw: string): AmountParse {
  const [text = '', fraction, ...more] = raw.trim().replace(/^Rp\s*/i, '').trim().split(',')

  if (text === '' && fraction === undefined) return { ok: false, error: 'Enter an amount' }
  // A comma is the Indonesian decimal mark. Zero cents ("150.000,00") are
  // fine; anything else is a fraction of a rupiah, which does not exist here.
  if (more.length > 0 || (fraction !== undefined && !/^0*$/.test(fraction))) {
    return { ok: false, error: 'Enter a whole rupiah amount, without cents' }
  }
  if (text === '') return { ok: false, error: 'Enter an amount' }
  if (text.startsWith('-')) {
    return { ok: false, error: 'Enter a positive amount' }
  }

  const grouped = /^\d{1,3}(\.\d{3})+$/.test(text)
  const plain = /^\d+$/.test(text)
  if (!grouped && !plain) {
    return { ok: false, error: 'Use digits only, for example 150000 or 150.000' }
  }

  const digits = grouped ? text.split('.').join('') : text
  // Leading zeros are fine ("0050"), but a bare run of zeros is not an amount.
  const value = Number(digits)
  if (!Number.isSafeInteger(value)) {
    return { ok: false, error: 'That amount is too large' }
  }
  if (value <= 0) return { ok: false, error: 'Enter an amount greater than zero' }
  if (value > MAX_AMOUNT) {
    return { ok: false, error: `Enter an amount up to ${formatIDR(MAX_AMOUNT)}` }
  }
  return { ok: true, value }
}

const idr = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
})

const plainNumber = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })

/** "Rp1.250.000" */
export function formatIDR(amount: number): string {
  return idr.format(amount)
}

/** "1.250.000" -- for inputs and dense table cells where the Rp is implied. */
export function formatAmount(amount: number): string {
  return plainNumber.format(amount)
}

/**
 * What an amount field shows while someone is typing in it: digits regrouped
 * the Indonesian way as they arrive, so 1500000 reads 1.500.000 immediately.
 * A decimal comma and what follows it are kept, not dropped, so that
 * parseAmountInput can still refuse cents instead of silently turning
 * "1500,75" into 150.075.
 */
export function formatAmountInput(raw: string): string {
  const [whole = '', ...rest] = raw.replace(/[^\d,]/g, '').split(',')
  const digits = whole.replace(/^0+(?=\d)/, '')
  const grouped =
    digits === '' ? '' : digits.length > 15 ? digits : plainNumber.format(Number(digits))
  return rest.length > 0 ? `${grouped},${rest.join('').slice(0, 2)}` : grouped
}

/**
 * Formats with an explicit sign. Used everywhere a figure's direction matters,
 * so meaning never rests on colour alone.
 */
export function formatSigned(amount: number): string {
  const sign = amount > 0 ? '+' : amount < 0 ? '−' : ''
  return `${sign}${formatIDR(Math.abs(amount))}`
}

/** Compact form for chart axes: "1,2 jt". */
export function formatCompact(amount: number): string {
  const abs = Math.abs(amount)
  const sign = amount < 0 ? '−' : ''
  if (abs >= 1_000_000_000) return `${sign}${round1(abs / 1_000_000_000)} M`
  if (abs >= 1_000_000) return `${sign}${round1(abs / 1_000_000)} jt`
  if (abs >= 1_000) return `${sign}${round1(abs / 1_000)} rb`
  return `${sign}${abs}`
}

function round1(value: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(
    Math.round(value * 10) / 10,
  )
}

/** Percentage of a budget consumed, clamped for display. 0 budget -> 0%. */
export function percentOf(spent: number, budget: number): number {
  if (budget <= 0) return 0
  return Math.round((spent / budget) * 100)
}
