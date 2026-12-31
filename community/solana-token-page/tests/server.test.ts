import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET as getActive } from '@/app/api/active/route'
import { GET as getPanel } from '@/app/api/token/[mint]/[panel]/route'
import { SAMPLE_MINT } from '@/lib/sample'
import { brake, PER_ADDRESS } from '@/lib/server/brake'
import { clearCache } from '@/lib/server/madeonsol'
import { PANEL_KEYS } from '@/lib/view-types'

const KEY = 'msk_this_must_never_leave_the_server'
const MINT = 'So11111111111111111111111111111111111111112'
const upstream = vi.fn<typeof fetch>()

let visitor = 0
const ask = (
  panel: string,
  { mint = MINT, query = '', headers = {} }: { mint?: string; query?: string; headers?: HeadersInit } = {},
) =>
  getPanel(
    new Request(`http://localhost/api/token/${mint}/${panel}${query}`, {
      headers: { 'x-forwarded-for': `10.0.0.${visitor}`, ...headers },
    }),
    { params: Promise.resolve({ mint, panel }) },
  )

beforeEach(() => {
  visitor += 1
  clearCache()
  upstream.mockReset()
  vi.stubGlobal('fetch', upstream)
  vi.stubEnv('MADEONSOL_API_KEY', KEY)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('without a key', () => {
  beforeEach(() => vi.stubEnv('MADEONSOL_API_KEY', '  '))

  it('answers every panel from the fixtures and calls nobody', async () => {
    for (const panel of PANEL_KEYS) {
      const response = await ask(panel, { mint: SAMPLE_MINT })
      expect(response.status).toBe(200)
      expect(await response.json()).toMatchObject({ ok: true })
    }
    expect(upstream).not.toHaveBeenCalled()
  })

  it('does not show sample numbers for a real token', async () => {
    expect(await (await ask('overview')).json()).toEqual({
      ok: false,
      error: { kind: 'no_key_access', retryAfterSeconds: null },
    })
  })
})

describe('with a key', () => {
  it('sends the key to the API and to nobody else', async () => {
    upstream.mockImplementation(async () => Response.json({ token: { mint: MINT, price_usd: 2 } }))
    const response = await ask('overview')
    const [url, init] = upstream.mock.calls[0]
    expect(url).toBe(`https://madeonsol.com/api/v1/token/${MINT}`)
    expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${KEY}`)
    expect(init?.redirect).toBe('error')
    expect(JSON.stringify([...response.headers]) + (await response.text())).not.toContain(KEY)
  })

  it.each([
    [400, {}, 'bad_request', 400],
    [401, { error: 'x' }, 'no_key_access', 502],
    [403, { error: 'tier_required' }, 'plan', 402],
    [403, { error: 'Invalid or revoked API key' }, 'no_key_access', 502],
    [404, {}, 'not_found', 404],
    [429, {}, 'rate_limited', 429],
    [500, {}, 'unavailable', 503],
    [503, {}, 'unavailable', 503],
  ])('turns a %i answer (%o) into %s without passing its text on', async (status, body, kind, ours) => {
    upstream.mockImplementation(async () =>
      Response.json({ ...body, message: `echo ${KEY}` }, { status, headers: { 'Retry-After': '17' } }),
    )
    const response = await ask('trades')
    const text = await response.text()
    expect(response.status).toBe(ours)
    expect(JSON.parse(text).error.kind).toBe(kind)
    expect(text).not.toContain(KEY)
    if (kind === 'rate_limited') expect(response.headers.get('retry-after')).toBe('17')
  })

  it('handles no connection, no JSON and an unexpected shape', async () => {
    upstream.mockRejectedValueOnce(new Error(`failed with ${KEY}`))
    expect(await (await ask('risk')).text()).toContain('"network"')
    upstream.mockResolvedValueOnce(new Response('<html>'))
    expect(await (await ask('risk')).text()).toContain('"unavailable"')
    upstream.mockResolvedValueOnce(Response.json({ hello: 1 }))
    expect(await (await ask('risk')).text()).toContain('"unavailable"')
  })

  it('shares one call between visitors, and does not remember failures', async () => {
    upstream.mockResolvedValueOnce(Response.json({}, { status: 503 }))
    await ask('trades')
    upstream.mockImplementation(async () => Response.json({ trades: [] }))
    await Promise.all([ask('trades'), ask('trades'), ask('trades')])
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it('asks again after an answer in an unexpected shape', async () => {
    upstream.mockResolvedValueOnce(Response.json({ hello: 1 }))
    await ask('holders')
    upstream.mockResolvedValueOnce(Response.json({ holders: [] }))
    expect((await ask('holders')).status).toBe(200)
  })

  it('refuses bad input before it costs a call', async () => {
    for (const response of [
      await ask('overview', { mint: '../me' }),
      await ask('overview', { mint: '0x4838B106FCe9647Bdf1E7877BF73cE8B0BAD5f97' }),
      await ask('secrets'),
      await ask('candles', { query: '?tf=7m' }),
      await ask('overview', { headers: { 'sec-fetch-site': 'cross-site' } }),
    ]) {
      expect(response.status).toBe(400)
    }
    expect(upstream).not.toHaveBeenCalled()
  })

  it('stops one address that asks too much, and lets others through', async () => {
    upstream.mockImplementation(async () => Response.json({ hot_tokens: [], period: '6h' }))
    const from = (address: string) =>
      getActive(new Request('http://localhost/api/active', { headers: { 'x-forwarded-for': address } }))
    for (let i = 0; i < PER_ADDRESS; i++) expect((await from('192.0.2.1')).status).toBe(200)
    const stopped = await from('192.0.2.1')
    expect(stopped.status).toBe(429)
    expect(Number(stopped.headers.get('retry-after'))).toBeGreaterThan(0)
    expect((await from('192.0.2.2')).status).toBe(200)
    expect(brake('192.0.2.1', Date.now() + 61_000)).toBeNull()
  })
})

it('keeps the key out of everything the browser can load', () => {
  const files = ['app', 'components', 'lib'].flatMap((dir) =>
    readdirSync(join(import.meta.dirname, '..', dir), { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => ({
        name: `${dir}/${f.replaceAll('\\', '/')}`,
        text: readFileSync(join(import.meta.dirname, '..', dir, f), 'utf8'),
      })),
  )
  expect(files.filter((f) => f.text.includes('process.env')).map((f) => f.name)).toEqual(['lib/server/madeonsol.ts'])
  for (const file of files.filter((f) => f.name.startsWith('lib/server/') && f.name !== 'lib/server/normalize.ts')) {
    expect(file.text, file.name).toContain("import 'server-only'")
  }
  for (const file of files.filter((f) => f.name.startsWith('components/'))) {
    expect(file.text, file.name).not.toContain('lib/server')
  }
})
