import { describe, expect, it } from 'vitest'
import {
  MAX_AMOUNT,
  MoneyError,
  formatAmount,
  formatCompact,
  formatIDR,
  formatSigned,
  formatAmountInput,
  parseAmountInput,
  percentOf,
  toMoney,
} from '@/lib/money'

describe('toMoney', () => {
  it('passes through safe integers', () => {
    expect(toMoney(2_650_000)).toBe(2_650_000)
    expect(toMoney(0)).toBe(0)
    expect(toMoney(-100)).toBe(-100)
  })

  it('parses the decimal strings Postgres returns for sums', () => {
    expect(toMoney('2650000')).toBe(2_650_000)
    expect(toMoney('-100000')).toBe(-100_000)
    expect(toMoney('0')).toBe(0)
  })

  it('treats null and undefined as zero', () => {
    expect(toMoney(null)).toBe(0)
    expect(toMoney(undefined)).toBe(0)
  })

  it('accepts bigint', () => {
    expect(toMoney(1_500_000n)).toBe(1_500_000)
  })

  it('throws rather than silently losing precision', () => {
    expect(() => toMoney('9007199254740993')).toThrow(MoneyError)
    expect(() => toMoney(1.5)).toThrow(MoneyError)
  })

  it('throws on values that are not whole numbers', () => {
    expect(() => toMoney('12.50')).toThrow(MoneyError)
    expect(() => toMoney('abc')).toThrow(MoneyError)
    expect(() => toMoney('1e6')).toThrow(MoneyError)
  })
})

describe('parseAmountInput', () => {
  it('accepts plain digits', () => {
    expect(parseAmountInput('150000')).toEqual({ ok: true, value: 150_000 })
  })

  it('accepts Indonesian grouping, which is what we format back', () => {
    expect(parseAmountInput('1.000.000')).toEqual({ ok: true, value: 1_000_000 })
    expect(parseAmountInput('150.000')).toEqual({ ok: true, value: 150_000 })
  })

  it('accepts a leading Rp and surrounding space', () => {
    expect(parseAmountInput('  Rp 250.000 ')).toEqual({ ok: true, value: 250_000 })
  })

  it('rejects misplaced group separators instead of stripping them', () => {
    expect(parseAmountInput('1.00.000').ok).toBe(false)
    expect(parseAmountInput('1.0000').ok).toBe(false)
    expect(parseAmountInput('.000').ok).toBe(false)
  })

  it('rejects cents rather than rounding them away', () => {
    const result = parseAmountInput('1500,75')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/whole rupiah/i)
    expect(parseAmountInput('1.500,7,5').ok).toBe(false)
  })

  it('accepts a decimal comma when the cents are zero', () => {
    expect(parseAmountInput('150.000,00')).toEqual({ ok: true, value: 150_000 })
    expect(parseAmountInput('150000,')).toEqual({ ok: true, value: 150_000 })
  })

  it('rejects zero, negatives and blanks', () => {
    expect(parseAmountInput('0').ok).toBe(false)
    expect(parseAmountInput('-5000').ok).toBe(false)
    expect(parseAmountInput('   ').ok).toBe(false)
  })

  it('rejects letters and scientific notation', () => {
    expect(parseAmountInput('1e6').ok).toBe(false)
    expect(parseAmountInput('12abc').ok).toBe(false)
    expect(parseAmountInput('NaN').ok).toBe(false)
  })

  it('rejects amounts beyond the supported range', () => {
    expect(parseAmountInput(String(MAX_AMOUNT)).ok).toBe(true)
    expect(parseAmountInput(String(MAX_AMOUNT + 1)).ok).toBe(false)
  })

  it('round-trips through the formatter', () => {
    for (const value of [1, 999, 1_000, 150_000, 2_650_000, 987_654_321]) {
      const parsed = parseAmountInput(formatAmount(value))
      expect(parsed).toEqual({ ok: true, value })
    }
  })
})

describe('formatAmountInput', () => {
  it('regroups digits as they are typed', () => {
    expect(formatAmountInput('1')).toBe('1')
    expect(formatAmountInput('1500')).toBe('1.500')
    expect(formatAmountInput('1500000')).toBe('1.500.000')
    expect(formatAmountInput('')).toBe('')
  })

  it('drops stray characters and leading zeros but keeps a decimal comma', () => {
    expect(formatAmountInput('Rp 1.5x00')).toBe('1.500')
    expect(formatAmountInput('0050')).toBe('50')
    expect(formatAmountInput('1500,75')).toBe('1.500,75')
    expect(formatAmountInput('1500,')).toBe('1.500,')
  })
})

describe('formatting', () => {
  it('formats rupiah the Indonesian way, with no decimals', () => {
    // CLDR disagrees across ICU versions about the space after "Rp", so
    // assert what we depend on: prefix, dot grouping, no decimals.
    expect(formatIDR(2_650_000).replace(/\u00a0/g, ' ')).toMatch(/^Rp ?2\.650\.000$/)
    expect(formatIDR(0).replace(/\u00a0/g, ' ')).toMatch(/^Rp ?0$/)
    expect(formatIDR(1_000)).not.toMatch(/,/)
  })

  it('always states direction with a sign, never colour alone', () => {
    expect(formatSigned(2_000_000)).toMatch(/^\+/)
    expect(formatSigned(-250_000)).toMatch(/^−/)
    expect(formatSigned(0)).not.toMatch(/^[+−]/)
  })

  it('compacts large figures for chart axes', () => {
    expect(formatCompact(2_650_000)).toBe('2,7 jt')
    expect(formatCompact(1_500_000_000)).toBe('1,5 M')
    expect(formatCompact(45_000)).toBe('45 rb')
    expect(formatCompact(-250_000)).toBe('−250 rb')
    expect(formatCompact(0)).toBe('0')
  })
})

describe('percentOf', () => {
  it('reports budget consumption', () => {
    expect(percentOf(50_000, 200_000)).toBe(25)
    expect(percentOf(200_000, 200_000)).toBe(100)
    expect(percentOf(250_000, 200_000)).toBe(125)
  })

  it('does not divide by zero', () => {
    expect(percentOf(50_000, 0)).toBe(0)
  })
})
