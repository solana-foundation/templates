import 'server-only'
import type { PanelError } from '@/lib/view-types'

/**
 * The only file that reads the API key. `server-only` makes the build fail if a browser component imports it.
 */

const BASE_URL = 'https://madeonsol.com/api/v1'
/** The slowest endpoints may take up to 18 seconds before they answer "unavailable" themselves. */
const TIMEOUT_MS = 20_000
const MAX_CACHED = 500

export const apiKey = () => process.env.MADEONSOL_API_KEY?.trim() || null

export class UpstreamError extends Error {
  constructor(readonly detail: PanelError) {
    super(`MadeOnSol API: ${detail.kind}`)
  }
}

const fail = (kind: PanelError['kind'], retryAfterSeconds: number | null = null) =>
  new UpstreamError({ kind, retryAfterSeconds })

/** `Retry-After` is a number of seconds here. Anything else is ignored. */
function retryAfter(response: Response) {
  const seconds = Number(response.headers.get('retry-after') ?? NaN)
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null
}

/** Maps a failed answer to one of our own error kinds. The API's text is never passed on to the browser. */
export async function toUpstreamError(response: Response) {
  switch (response.status) {
    case 400:
      return fail('bad_request')
    case 401:
      return fail('no_key_access')
    case 403: {
      const body = (await response.json().catch(() => null)) as { error?: unknown } | null
      return fail(body?.error === 'tier_required' ? 'plan' : 'no_key_access')
    }
    case 404:
      return fail('not_found')
    case 429:
      return fail('rate_limited', retryAfter(response) ?? 60)
    default:
      return fail('unavailable', retryAfter(response))
  }
}

async function request(path: string, key: string): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
      // The key must not follow a redirect to another host.
      redirect: 'error',
    })
  } catch {
    throw fail('network')
  }
  if (!response.ok) throw await toUpstreamError(response)
  try {
    return await response.json()
  } catch {
    throw fail('unavailable')
  }
}

export interface Answer<T> {
  data: T
  /** When the API gave this answer, which can be a little earlier than now. */
  loadedAt: string
}

/** `expires` is set once the answer is in: a slow call is shared for as long as it runs. */
const cache = new Map<string, { expires: number; answer: Promise<Answer<unknown>> }>()

/**
 * GET with a short in-memory cache. Ten people on the same token share one API call, also while it is running.
 * Failures are not kept, and neither are answers that `read` refuses.
 */
export function getCached<T>(path: string, ttlSeconds: number, read: (body: unknown) => T): Promise<Answer<T>> {
  const key = apiKey()
  if (!key) return Promise.reject(fail('no_key_access'))
  const hit = cache.get(path)
  // Every path is always read by the same function, so the stored type is T.
  if (hit && hit.expires > Date.now()) return hit.answer as Promise<Answer<T>>

  const answer = request(path, key).then((body) => ({ data: read(body), loadedAt: new Date().toISOString() }))
  const entry = { expires: Infinity, answer }
  cache.delete(path)
  cache.set(path, entry)
  answer.then(
    () => {
      entry.expires = Date.now() + ttlSeconds * 1000
    },
    () => {
      if (cache.get(path) === entry) cache.delete(path)
    },
  )
  // Map keeps insertion order, so the first key is the oldest.
  while (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value as string)
  return answer
}

export const clearCache = () => cache.clear()
