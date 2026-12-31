import { isSolanaAddress } from '@/lib/address'
import { loadPanel } from '@/lib/server/panels'
import { guard, json } from '@/lib/server/respond'
import { PANEL_KEYS, TIMEFRAMES } from '@/lib/view-types'

/** GET /api/token/{mint}/{overview|candles|trades|known|risk|holders}?tf=5m */
export async function GET(request: Request, { params }: { params: Promise<{ mint: string; panel: string }> }) {
  const { mint, panel } = await params
  const key = PANEL_KEYS.find((k) => k === panel)
  const timeframe = TIMEFRAMES.find((tf) => tf === (new URL(request.url).searchParams.get('tf') ?? '5m'))
  if (!key || !timeframe || !isSolanaAddress(mint)) {
    return json({ ok: false, error: { kind: 'bad_request', retryAfterSeconds: null } })
  }
  return guard(request) ?? json(await loadPanel(key, { mint, timeframe }))
}
