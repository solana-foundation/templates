import 'server-only'
import candlesFixture from '@/fixtures/candles.json'
import holdersFixture from '@/fixtures/holders.json'
import knownFixture from '@/fixtures/kol-trades.json'
import overviewFixture from '@/fixtures/token.json'
import riskFixture from '@/fixtures/risk.json'
import tradesFixture from '@/fixtures/trades.json'
import { SAMPLE_MINT, SAMPLE_NOW } from '@/lib/sample'
import type { ActiveTokens, ApiResult, PanelData, PanelKey, Timeframe } from '@/lib/view-types'
import { apiKey, getCached, UpstreamError, type Answer } from './madeonsol'
import * as normalize from './normalize'

interface Request {
  mint: string
  timeframe: Timeframe
}

interface Panel<K extends PanelKey> {
  /** Path under the API base URL. `mint` has already passed the address check. */
  path: (request: Request) => string
  /** How long one answer is shared between visitors. */
  ttlSeconds: number
  fixture: unknown
  normalize: (body: unknown, request: Request, options: normalize.Options) => PanelData[K]
}

const PANELS: { [K in PanelKey]: Panel<K> } = {
  overview: {
    path: ({ mint }) => `/token/${mint}`,
    ttlSeconds: 10,
    fixture: overviewFixture,
    normalize: (body, { mint }) => normalize.normalizeOverview(body, mint),
  },
  candles: {
    path: ({ mint, timeframe }) => `/tokens/${mint}/candles?tf=${timeframe}&limit=300`,
    ttlSeconds: 30,
    fixture: candlesFixture,
    normalize: (body, { timeframe }) => normalize.normalizeCandles(body, timeframe),
  },
  trades: {
    path: ({ mint }) => `/tokens/${mint}/trades?limit=50`,
    ttlSeconds: 10,
    fixture: tradesFixture,
    normalize: (body, _request, options) => normalize.normalizeTrades(body, options),
  },
  known: {
    path: ({ mint }) => `/kol/tokens/${mint}/trades?limit=100`,
    ttlSeconds: 30,
    fixture: knownFixture,
    normalize: (body, _request, options) => normalize.normalizeKnownTrades(body, options),
  },
  risk: {
    path: ({ mint }) => `/tokens/${mint}/risk`,
    ttlSeconds: 60,
    fixture: riskFixture,
    normalize: (body) => normalize.normalizeRisk(body),
  },
  holders: {
    path: ({ mint }) => `/tokens/${mint}/holders`,
    ttlSeconds: 120,
    fixture: holdersFixture,
    normalize: (body) => normalize.normalizeHolders(body),
  },
}

async function toResult<T>(load: () => Answer<T> | Promise<Answer<T>>): Promise<ApiResult<T>> {
  try {
    return { ok: true, ...(await load()) }
  } catch (error) {
    if (error instanceof UpstreamError) return { ok: false, error: error.detail }
    // The answer had an unexpected shape. Say so on the server; the browser only learns that it failed.
    console.error(error)
    return { ok: false, error: { kind: 'unavailable', retryAfterSeconds: null } }
  }
}

export function loadPanel<K extends PanelKey>(key: K, request: Request): Promise<ApiResult<PanelData[K]>> {
  const panel: Panel<K> = PANELS[key]
  if (!apiKey()) {
    if (request.mint !== SAMPLE_MINT) {
      return Promise.resolve({ ok: false, error: { kind: 'no_key_access', retryAfterSeconds: null } })
    }
    return toResult(() => ({
      data: panel.normalize(panel.fixture, request, { linkTransactions: false }),
      loadedAt: SAMPLE_NOW,
    }))
  }
  return toResult(() =>
    getCached(panel.path(request), panel.ttlSeconds, (body) =>
      panel.normalize(body, request, { linkTransactions: true }),
    ),
  )
}

export const loadActiveTokens = (): Promise<ApiResult<ActiveTokens>> =>
  toResult(() => getCached('/kol/tokens/hot?period=6h&limit=12', 60, normalize.normalizeActive))
