import { loadActiveTokens } from '@/lib/server/panels'
import { guard, json } from '@/lib/server/respond'

/** GET /api/active: tokens that known traders bought in the last hours, for the start screen. */
export async function GET(request: Request) {
  return guard(request) ?? json(await loadActiveTokens())
}
