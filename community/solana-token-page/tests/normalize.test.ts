import { describe, expect, it } from 'vitest'
import * as n from '@/lib/server/normalize'

const MINT = 'So11111111111111111111111111111111111111112'
const live = { linkTransactions: true }

describe('overview', () => {
  it('keeps unknown fields null instead of zero', () => {
    const view = n.normalizeOverview(
      { token: { mint: MINT, price_usd: null, market_cap: undefined, holder_count: '12' } },
      MINT,
    )
    expect(view.priceUsd).toBeNull()
    expect(view.stats.every((s) => s.value === null)).toBe(true)
    expect(view.changes.every((c) => c.pct === null)).toBe(true)
  })

  it('keeps a real zero', () => {
    const view = n.normalizeOverview({ token: { liquidity_usd: 0 } }, MINT)
    expect(view.stats.find((s) => s.label === 'Liquidity')?.value).toBe(0)
  })

  it('explains a withheld price', () => {
    expect(
      n.normalizeOverview({ token: { price_usd: null, price_reason: 'stale_vs_active_tape' } }, MINT).priceNote,
    ).toMatch(/older/)
  })

  it.each(['javascript:alert(1)', 'http://example.com/a.png', 'data:image/svg+xml,<svg/>', 'nonsense', 7])(
    'drops the image address %s',
    (image_url) => {
      expect(n.normalizeOverview({ token: { image_url } }, MINT).imageUrl).toBeNull()
    },
  )
})

describe('candles', () => {
  it('sorts them, and leaves a gap where a price is missing', () => {
    const candle = { open: 1, high: 2, low: 0.5, close: 1.5, volume_usd: null }
    const view = n.normalizeCandles(
      {
        timeframe: '1h',
        candles: [
          { ...candle, t: '2026-12-31T02:00:00Z' },
          { ...candle, t: '2026-12-31T01:00:00Z', low: null },
          { ...candle, t: '2026-12-31T00:00:00Z' },
        ],
      },
      '1h',
    )
    expect(view.timeframe).toBe('1h')
    expect(view.candles.map((c) => new Date(c.time * 1000).getUTCHours())).toEqual([0, 2])
    expect(view.candles[0].volumeUsd).toBeNull()
  })
})

it('refuses candles of another length than was asked for, and draws each time once', () => {
  const candle = { t: '2026-12-31T00:00:00Z', open: 1, high: 2, low: 0.5, close: 1.5, volume_usd: 1 }
  expect(() => n.normalizeCandles({ timeframe: '1h', candles: [] }, '5m')).toThrow(/Asked for 5m/)
  const twice = n.normalizeCandles({ timeframe: '5m', candles: [candle, { ...candle, close: 1.6 }] }, '5m')
  expect(twice.candles.map((c) => c.close)).toEqual([1.6])
})

describe('holders', () => {
  it('ranks by circulating supply, the same measure as the top 10', () => {
    const { rows } = n.normalizeHolders({ holders: [{ owner: MINT, pct_of_supply: 1, pct_of_circulating: 2 }] })
    expect(rows[0].pct).toBe(2)
  })

  it('says when only the largest accounts could be read', () => {
    expect(n.normalizeHolders({ holders: [], source: { method: 'holder_index' } }).complete).toBe(true)
    expect(n.normalizeHolders({ holders: [], source: { method: 'getTokenLargestAccounts' } }).complete).toBe(false)
  })
})

describe('trades', () => {
  const trade = { tx_signature: 'sig', wallet_address: MINT, action: 'buy', traded_at: '2026-12-31T00:00:00Z' }

  it('gives two trades of one transaction different ids', () => {
    const { trades } = n.normalizeTrades({ trades: [trade, trade, { ...trade, event: { event_id: 'sig:2' } }] }, live)
    expect(new Set(trades.map((t) => t.id)).size).toBe(3)
  })

  it('keeps an unknown amount null and links only real transactions', () => {
    const body = { trades: [{ ...trade, sol_amount: null, price_usd: null }] }
    expect(n.normalizeTrades(body, live).trades[0]).toMatchObject({
      amount: null,
      priceUsd: null,
      txUrl: 'https://explorer.solana.com/tx/sig',
    })
    expect(n.normalizeTrades(body, { linkTransactions: false }).trades[0].txUrl).toBeNull()
  })
})

describe('risk', () => {
  it('never turns an unfamiliar status into a pass, and puts problems first', () => {
    const { checks, complete } = n.normalizeRisk({
      factors: [
        { key: 'a', label: 'A', status: 'ok' },
        { key: 'b', label: 'B', status: 'brand_new' },
        { key: 'c', label: 'C', status: 'danger' },
      ],
    })
    expect(checks.map((c) => c.status)).toEqual(['danger', 'unknown', 'ok'])
    expect(complete).toBe(false)
  })
})

it('reports the delay of the free plan', () => {
  expect(n.normalizeKnownTrades({ trades: [], delay_seconds: 300 }, live).delayMinutes).toBe(5)
  expect(n.normalizeKnownTrades({ trades: [] }, live).delayMinutes).toBeNull()
})

it('leaves out one broken entry, but refuses a list in which nothing is usable', () => {
  const good = { wallet_address: MINT, action: 'buy', traded_at: '2026-12-31T00:00:00Z' }
  expect(n.normalizeTrades({ trades: [null, good, { action: 'burn' }] }, live).trades).toHaveLength(1)
  expect(() => n.normalizeTrades({ trades: [null, { action: 'burn' }] }, live)).toThrow(/no usable/)
})

it('refuses an answer without its list, because an empty list would say "there are none"', () => {
  for (const read of [
    () => n.normalizeTrades({}, live),
    () => n.normalizeHolders({ holders: null }),
    () => n.normalizeCandles({ timeframe: '5m' }, '5m'),
    () => n.normalizeOverview(null, MINT),
    () => n.normalizeRisk('text'),
    () => n.normalizeKnownTrades([], live),
    () => n.normalizeActive({}),
  ]) {
    expect(read).toThrow(/no "/)
  }
})
