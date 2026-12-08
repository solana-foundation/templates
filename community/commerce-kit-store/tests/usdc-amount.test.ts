import { describe, expect, it } from 'vitest'
import { usdcMinorUnits } from '../src/lib/usdc-amount'

describe('USDC minor units', () => {
  it.each([
    [9.99, 9_990_000n],
    [0.000001, 1n],
    [1, 1_000_000n],
  ])('converts %s USDC', (value, expected) => {
    expect(usdcMinorUnits(value)).toBe(expected)
  })
  it.each([0, -1, NaN, Infinity, Number.MAX_SAFE_INTEGER, 0.0000001])('rejects invalid amount %s', (value) => {
    expect(() => usdcMinorUnits(value)).toThrow()
  })
})
