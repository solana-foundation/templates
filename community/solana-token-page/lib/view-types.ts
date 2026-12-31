/**
 * What the page shows, independent of where the data comes from.
 *
 * Components only import these types. To use another data source, write a new version of
 * `lib/server/normalize.ts` that returns them. In every type, `null` means "unknown": the page prints
 * the word "unknown" and never a zero.
 */

export interface TokenOverview {
  address: string
  name: string | null
  symbol: string | null
  imageUrl: string | null
  priceUsd: number | null
  priceObservedAt: string | null
  /** Why there is no price, in plain words. Null when there is a price or no reason was given. */
  priceNote: string | null
  changes: { label: string; pct: number | null }[]
  stats: { label: string; value: number | null; unit: 'usd' | 'count' }[]
}

export interface Candle {
  /** Start of the candle, Unix seconds. */
  time: number
  open: number
  high: number
  low: number
  close: number
  volumeUsd: number | null
}

export interface CandleSeries {
  timeframe: Timeframe
  candles: Candle[]
}

export const TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d'] as const
export type Timeframe = (typeof TIMEFRAMES)[number]

export interface Trade {
  id: string
  at: string
  side: 'buy' | 'sell'
  amount: number | null
  priceUsd: number | null
  trader: string
  /** Null for sample data, which has no real transaction behind it. */
  txUrl: string | null
}

export interface TradeTape {
  unit: string
  trades: Trade[]
}

export interface Holders {
  count: number | null
  top10Pct: number | null
  /** Shares that sit in pools, curves and burn addresses, and are left out of the ranking. */
  setAside: { label: string; pct: number | null }[]
  rows: {
    rank: number
    owner: string
    name: string | null
    /** Percent of the circulating supply. */ pct: number | null
    labels: string[]
  }[]
  /** False when only the largest accounts could be read, so smaller holders can be missing. */
  complete: boolean
}

export type CheckStatus = 'danger' | 'warn' | 'unknown' | 'ok' | 'not_assessed'

export interface Risk {
  /** 0 to 100. */
  score: number | null
  higherIs: 'riskier' | 'safer'
  band: string | null
  /** False when at least one input could not be read, so the score can still change. */
  complete: boolean
  checks: { key: string; label: string; status: CheckStatus; detail: string }[]
}

export interface KnownTrades {
  unit: string
  /** Minutes the data runs behind, when the plan has a delay. */
  delayMinutes: number | null
  trades: {
    id: string
    at: string
    name: string | null
    wallet: string
    side: 'buy' | 'sell'
    amount: number | null
    marketCapUsd: number | null
    txUrl: string | null
  }[]
}

export interface ActiveTokens {
  windowHours: number
  tokens: {
    address: string
    name: string | null
    symbol: string | null
    imageUrl: string | null
    knownTraders: number | null
  }[]
}

export interface PanelData {
  overview: TokenOverview
  candles: CandleSeries
  trades: TradeTape
  known: KnownTrades
  risk: Risk
  holders: Holders
}
export type PanelKey = keyof PanelData
export const PANEL_KEYS: readonly PanelKey[] = ['overview', 'candles', 'trades', 'known', 'risk', 'holders']

export type ErrorKind =
  | 'no_key_access' // the key is missing, wrong or revoked
  | 'plan' // the key works, its plan does not include this
  | 'not_found'
  | 'bad_request'
  | 'rate_limited'
  | 'unavailable' // the data source is down or refused to answer
  | 'network' // no answer at all

export interface PanelError {
  kind: ErrorKind
  retryAfterSeconds: number | null
}

/** The JSON body of every route in `app/api`. */
export type ApiResult<T> = { ok: true; data: T; loadedAt: string } | { ok: false; error: PanelError }

export type PanelState<T> =
  | { status: 'loading' }
  | { status: 'error'; error: PanelError }
  /** `refreshError` is set when a later refresh failed: the last good data stays on screen. */
  | { status: 'ready'; data: T; loadedAt: string; refreshError?: PanelError }

export type PanelStates = { [K in PanelKey]: PanelState<PanelData[K]> }
