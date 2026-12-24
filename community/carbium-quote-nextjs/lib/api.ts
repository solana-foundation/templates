/** Calls one of this app's routes; a refusal becomes an Error with the route's own message. */
export async function api<T>(path: string, init: { body?: object; signal?: AbortSignal } = {}): Promise<T> {
  const { body, signal } = init
  const response = await fetch(path, {
    signal,
    ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })
  const json = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(json.error ?? `The server answered HTTP ${response.status}.`)
  return json as T
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))
