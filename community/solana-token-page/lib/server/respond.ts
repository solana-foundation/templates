import 'server-only'
import type { ApiResult, ErrorKind } from '@/lib/view-types'
import { apiKey } from './madeonsol'
import { brake } from './brake'

const STATUS: Record<ErrorKind, number> = {
  // Not 401: the visitor of this page cannot log in. The server's own key is the problem.
  no_key_access: 502,
  plan: 402,
  not_found: 404,
  bad_request: 400,
  rate_limited: 429,
  unavailable: 503,
  network: 504,
}

export function json<T>(result: ApiResult<T>): Response {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (!result.ok && result.error.retryAfterSeconds) headers.set('Retry-After', String(result.error.retryAfterSeconds))
  return Response.json(result, { status: result.ok ? 200 : STATUS[result.error.kind], headers })
}

/** Runs before every call that can cost quota. Returns an answer when the request must stop here. */
export function guard(request: Request): Response | null {
  // Other websites must not use this route from their visitors' browsers.
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return json({ ok: false, error: { kind: 'bad_request', retryAfterSeconds: null } })
  }
  if (!apiKey()) return null
  const address = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const wait = brake(address)
  return wait === null ? null : json({ ok: false, error: { kind: 'rate_limited', retryAfterSeconds: wait } })
}
