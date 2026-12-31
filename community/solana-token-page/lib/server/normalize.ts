import {
  type ActiveTokens,
  type CandleSeries,
  type CheckStatus,
  type Holders,
  type KnownTrades,
  type Risk,
  type Timeframe,
  type TokenOverview,
  type TradeTape,
} from '@/lib/view-types'

/**
 * Turns MadeOnSol API answers into the view types. Pure functions, used for live answers and fixtures alike.
 * The input is `unknown` on purpose: a field that is missing or has another type becomes null, never 0.
 *
 * API contract: https://madeonsol.com/api/v1/openapi.json
 */

type Json = Record<string, unknown>

const obj = (v: unknown): Json => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Json) : {})
const str = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v : null)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const side = (v: unknown): 'buy' | 'sell' | null => (v === 'buy' || v === 'sell' ? v : null)

/**
 * Reads a list. `read` returns null for an entry that misses something essential, and that entry is left out.
 * Without a list, or when no entry is usable, this throws: "there are no trades" would be a false statement.
 */
function readList<T>(v: unknown, field: string, read: (entry: Json, index: number) => T | null): T[] {
  if (!Array.isArray(v)) throw new Error(`The API answer has no "${field}" list`)
  const rows = v.flatMap((entry, index) => read(obj(entry), index) ?? [])
  if (v.length > 0 && rows.length === 0) throw new Error(`The API answer has no usable entry in "${field}"`)
  return rows
}

/** Token images are chosen by whoever made the token. Only https addresses are passed on. */
function imageUrl(v: unknown) {
  const url = str(v)
  return url && URL.canParse(url) && new URL(url).protocol === 'https:' ? url : null
}

export interface Options {
  /** Sample transactions do not exist, so they get no explorer link. */
  linkTransactions: boolean
}

const txUrl = (signature: string | null, { linkTransactions }: Options) =>
  signature && linkTransactions ? `https://explorer.solana.com/tx/${encodeURIComponent(signature)}` : null

const PRICE_NOTES: Record<string, string> = {
  stale_vs_active_tape: 'The last known price is older than recent trades, so it is not shown.',
  tape_unavailable: 'The last known price is old and recent trades could not be checked, so it is not shown.',
}

export function normalizeOverview(body: unknown, mint: string): TokenOverview {
  const { token: raw } = obj(body)
  if (typeof raw !== 'object' || raw === null) throw new Error('The API answer has no "token"')
  const token = obj(raw)
  const change = obj(token.mc_change_pct)
  const priceUsd = num(token.price_usd)
  return {
    address: str(token.mint) ?? mint,
    name: str(token.name),
    symbol: str(token.symbol),
    imageUrl: imageUrl(token.image_url),
    priceUsd,
    priceObservedAt: str(token.price_observed_at),
    priceNote: priceUsd === null ? (PRICE_NOTES[str(token.price_reason) ?? ''] ?? null) : null,
    changes: ['5m', '15m', '1h', '4h'].map((label) => ({ label, pct: num(change[label]) })),
    stats: [
      { label: 'Market cap', value: num(token.market_cap), unit: 'usd' },
      { label: 'Liquidity', value: num(token.liquidity_usd), unit: 'usd' },
      { label: '24h volume', value: num(token.volume_24h_usd), unit: 'usd' },
      { label: '24h trades', value: num(token.trades_24h), unit: 'count' },
      { label: 'Holders', value: num(token.holder_count), unit: 'count' },
    ],
  }
}

export function normalizeCandles(body: unknown, requested: Timeframe): CandleSeries {
  const root = obj(body)
  if (root.timeframe !== requested) throw new Error(`Asked for ${requested} candles, got ${String(root.timeframe)}`)
  const candles = readList(root.candles, 'candles', (c) => {
    const time = Date.parse(str(c.t) ?? '') / 1000
    const [open, high, low, close] = [num(c.open), num(c.high), num(c.low), num(c.close)]
    // A candle without all four prices cannot be drawn. It stays a gap; nothing is filled in.
    if (!Number.isFinite(time) || open === null || high === null || low === null || close === null) return null
    return { time, open, high, low, close, volumeUsd: num(c.volume_usd) }
  })
  // The chart needs them in order, each time once. Of two candles for one time, the later entry wins.
  const byTime = new Map(candles.map((c) => [c.time, c]))
  return { timeframe: requested, candles: [...byTime.values()].sort((a, b) => a.time - b.time) }
}

export function normalizeTrades(body: unknown, options: Options): TradeTape {
  const trades = readList(obj(body).trades, 'trades', (t, index) => {
    const [action, at, trader] = [side(t.action), str(t.traded_at), str(t.wallet_address)]
    if (!action || !at || !trader) return null
    const signature = str(t.tx_signature)
    // One transaction can hold several trades, so the signature alone is not a unique key.
    const id = str(obj(t.event).event_id) ?? `${signature}:${trader}:${index}`
    return {
      id,
      at,
      side: action,
      amount: num(t.sol_amount),
      priceUsd: num(t.price_usd),
      trader,
      txUrl: txUrl(signature, options),
    }
  })
  return { unit: 'SOL', trades }
}

export function normalizeHolders(body: unknown): Holders {
  const root = obj(body)
  const concentration = obj(root.concentration)
  return {
    count: num(concentration.holder_count),
    top10Pct: num(concentration.top10_share),
    setAside: [
      { label: 'In pools, of total supply', pct: num(concentration.pool_pct) },
      { label: 'Burned, of total supply', pct: num(concentration.burned_pct) },
    ],
    rows: readList(root.holders, 'holders', (h, index) => {
      const owner = str(h.owner)
      if (!owner) return null
      const labels = (Array.isArray(h.labels) ? h.labels : []).filter((l): l is string => typeof l === 'string')
      return {
        rank: num(h.rank) ?? index + 1,
        owner,
        name: str(h.kol_name),
        pct: num(h.pct_of_circulating),
        // A named holder already carries the known-trader mark.
        labels: labels.filter((l) => l !== 'kol').map((l) => l.replaceAll('_', ' ')),
      }
    }),
    // The complete list of holders cannot be read for every token. Then the API ranks the largest accounts only.
    complete: obj(root.source).method !== 'getTokenLargestAccounts',
  }
}

const CHECK_ORDER: readonly CheckStatus[] = ['danger', 'warn', 'unknown', 'ok', 'not_assessed']

export function normalizeRisk(body: unknown): Risk {
  const root = obj(body)
  const checks = readList(root.factors, 'factors', (f, index) => ({
    key: str(f.key) ?? String(index),
    label: str(f.label) ?? 'Unnamed check',
    // A status this page does not know is not a pass.
    status: CHECK_ORDER.find((s) => s === f.status) ?? 'unknown',
    detail: str(f.detail) ?? '',
  }))
  return {
    score: num(root.risk_score),
    higherIs: 'riskier',
    band: str(root.band),
    complete: obj(root.assessment).status === 'complete',
    checks: checks.sort((a, b) => CHECK_ORDER.indexOf(a.status) - CHECK_ORDER.indexOf(b.status)),
  }
}

export function normalizeKnownTrades(body: unknown, options: Options): KnownTrades {
  const root = obj(body)
  const delaySeconds = num(root.delay_seconds)
  return {
    unit: 'SOL',
    delayMinutes: delaySeconds ? Math.round(delaySeconds / 60) : null,
    trades: readList(root.trades, 'trades', (t, index) => {
      const [action, at, wallet] = [side(t.action), str(t.traded_at), str(t.wallet)]
      if (!action || !at || !wallet) return null
      return {
        id: str(t.id) ?? `${wallet}:${at}:${index}`,
        at,
        name: str(t.kol_name),
        wallet,
        side: action,
        amount: num(t.sol_amount),
        marketCapUsd: num(t.market_cap_usd_at_trade),
        txUrl: txUrl(str(t.tx_signature), options),
      }
    }),
  }
}

export function normalizeActive(body: unknown): ActiveTokens {
  const root = obj(body)
  return {
    windowHours: root.period === '1h' ? 1 : 6,
    tokens: readList(root.hot_tokens, 'hot_tokens', (t) => {
      const address = str(t.token_mint)
      if (!address) return null
      return {
        address,
        name: str(t.token_name),
        symbol: str(t.token_symbol),
        imageUrl: imageUrl(t.token_image_url),
        knownTraders: num(t.kols_recent),
      }
    }),
  }
}
