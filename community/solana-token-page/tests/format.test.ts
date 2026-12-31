import { describe, expect, it } from 'vitest'
import { formatAge, formatAmount, formatCount, formatPct, formatPriceText, formatUsd, priceParts } from '@/lib/format'

describe('unknown values', () => {
  it('prints null as unknown and zero as zero', () => {
    for (const format of [formatUsd, formatCount, formatPct, formatAmount]) {
      expect(format(null)).toBe('unknown')
      expect(format(0)).toMatch(/^\$?0/)
    }
    expect(formatAge(null, '2026-01-01T00:00:00Z')).toBe('unknown')
    expect(formatAge('not a date', '2026-01-01T00:00:00Z')).toBe('unknown')
  })

  it('never rounds a small value to zero', () => {
    expect(formatPct(0.004)).toBe('under 0.01%')
    expect(formatPct(-0.004)).toBe('above -0.01%')
    expect(formatAmount(0.0004)).toBe('under 0.001')
  })
})

describe('prices', () => {
  it.each([
    [0, '0', '0'],
    [1, '1.00', '1.00'],
    [142.5, '142.50', '142.50'],
    [0.5, '0.5000', '0.5000'],
    [0.00042, '0.0004200', '0.0004200'],
    [0.00004213, '0.0₄4213', '0.00004213'],
    [4.2137e-10, '0.0₉4214', '0.0000000004214'],
    [1e-12, '0.0₁₁1000', '0.000000000001000'],
    // Rounds up into the next power of ten: the number of zeros has to follow.
    [0.0000999999, '0.0001000', '0.0001000'],
    [0.99999, '1.00', '1.00'],
  ])('writes %s as %s', (value, text, plain) => {
    expect(formatPriceText(value)).toBe(text)
    expect(priceParts(value).plain).toBe(plain)
  })
})

it('counts age from the given moment, not from today', () => {
  const now = '2026-12-31T12:00:00Z'
  expect(formatAge('2026-12-31T11:59:48Z', now)).toBe('12s')
  expect(formatAge('2026-12-31T08:30:00Z', now)).toBe('3h')
  expect(formatAge('2026-12-29T12:00:00Z', now)).toBe('2d')
  // A clock that runs slightly behind must not show a negative age.
  expect(formatAge('2026-12-31T12:00:03Z', now)).toBe('0s')
})
