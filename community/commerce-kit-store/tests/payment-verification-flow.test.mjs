// @vitest-environment jsdom
import assert from 'node:assert/strict'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, test, vi } from 'vitest'
import { useHeadlessCheckout } from '../src/hooks/use-headless-checkout'

const React = { act }
const recipient = '11111111111111111111111111111112'
const reference = '11111111111111111111111111111114'
const mint = process.env.NEXT_PUBLIC_USDC_MINT || 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const paid = '1'.repeat(64)
const junk = '1'.repeat(63) + '2'
let lookup, fetchTransaction, createQr, found, verified, root, latest, mounted

const client = {
  rpc: {
    getSignaturesForAddress: (...args) => ({ send: () => lookup(...args) }),
    getTransaction: (...args) => ({ send: () => fetchTransaction(...args) }),
  },
}
vi.mock('@solana/react', () => ({ useClient: () => client }))
vi.mock('@solana/kit', async (original) => ({
  ...(await original()),
  generateKeyPair: async () => ({ publicKey: 'unused' }),
  getAddressFromPublicKey: async () => reference,
}))
vi.mock('@solana-commerce/headless', () => ({
  createBuyNowRequest: () => ({}),
  createCartRequest: () => ({}),
  createSolanaPayRequest: (...args) => createQr(...args),
}))

function transaction(received = true) {
  return {
    blockTime: 123n,
    meta: {
      err: null,
      preTokenBalances: [{ owner: recipient, mint, uiTokenAmount: { amount: '5000000' } }],
      postTokenBalances: [{ owner: recipient, mint, uiTokenAmount: { amount: received ? '6000000' : '5000000' } }],
    },
    transaction: { message: { accountKeys: [{ pubkey: reference }] } },
  }
}
function deferred() {
  let resolve
  const promise = new Promise((finish) => {
    resolve = finish
  })
  return { promise, resolve }
}
async function open() {
  await React.act(async () => {
    await latest.openCheckout(1)
  })
}
async function tick(ms = 2000) {
  await React.act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
async function unmount() {
  if (!mounted) return
  await React.act(async () => {
    root.unmount()
  })
  mounted = false
}

beforeEach(async () => {
  vi.useFakeTimers()
  vi.stubEnv('NEXT_PUBLIC_MERCHANT_WALLET', recipient)
  lookup = vi.fn(async () => [{ signature: paid, err: null }])
  fetchTransaction = vi.fn(async () => transaction())
  createQr = vi.fn(async () => ({ url: new URL('https://example.com'), qr: '<svg />' }))
  found = vi.fn()
  verified = vi.fn()
  mounted = true
  root = renderHook(() => {
    latest = useHeadlessCheckout({ onPaymentFound: found, onPaymentVerified: verified })
    return latest
  })
})
afterEach(async () => {
  await unmount()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

test('confirms a valid receipt once and stops polling', async () => {
  await open()
  assert.equal(latest.status, 'confirmed')
  assert.equal(found.mock.calls.length, 1)
  assert.equal(verified.mock.calls.length, 1)
  assert.deepEqual(fetchTransaction.mock.calls[0][1], {
    encoding: 'jsonParsed',
    commitment: 'confirmed',
    maxSupportedTransactionVersion: 1,
  })
  await tick(10_000)
  assert.equal(lookup.mock.calls.length, 1)
})

test('uses the configured mint for the QR and ignores a receipt in another mint', async () => {
  const other = transaction()
  for (const balance of [...other.meta.preTokenBalances, ...other.meta.postTokenBalances]) {
    balance.mint = '11111111111111111111111111111113'
  }
  fetchTransaction.mockResolvedValueOnce(other)
  await open()
  assert.equal(createQr.mock.calls[0][0].splToken, mint)
  assert.equal(latest.status, 'pending')
  assert.equal(verified.mock.calls.length, 0)
  await tick()
  assert.equal(latest.status, 'confirmed')
  assert.equal(verified.mock.calls.length, 1)
})

test.each([
  ['found', false],
  ['found', true],
  ['verified', false],
  ['verified', true],
])('a failing %s callback (async=%s) cannot undo confirmation or retry callbacks', async (name, asynchronous) => {
  const failure = new Error('Application callback failed')
  const report = vi.spyOn(console, 'error').mockImplementation(() => {})
  const callback = name === 'found' ? found : verified
  callback.mockImplementation(() => {
    if (asynchronous) return Promise.reject(failure)
    throw failure
  })
  await open()
  assert.equal(latest.status, 'confirmed')
  assert.equal(latest.signature, paid)
  assert.equal(latest.verificationResult.verified, true)
  assert.equal(latest.error, null)
  assert.equal(found.mock.calls.length, 1)
  assert.equal(verified.mock.calls.length, 1)
  assert.deepEqual(report.mock.calls, [['Payment confirmation callback failed', failure]])
  await tick(60_000)
  assert.equal(latest.status, 'confirmed')
  assert.equal(lookup.mock.calls.length, 1)
  assert.equal(fetchTransaction.mock.calls.length, 1)
  assert.equal(found.mock.calls.length, 1)
  assert.equal(verified.mock.calls.length, 1)
})

test('both failing success callbacks run once without restarting verification', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  found.mockImplementation(() => {
    throw new Error('Found callback failed')
  })
  verified.mockRejectedValue(new Error('Verified callback failed'))
  await open()
  await tick(60_000)
  assert.equal(latest.status, 'confirmed')
  assert.equal(latest.error, null)
  assert.equal(found.mock.calls.length, 1)
  assert.equal(verified.mock.calls.length, 1)
  assert.equal(lookup.mock.calls.length, 1)
})

test('closing checkout while the found callback is pending prevents a stale verified callback', async () => {
  const pending = deferred()
  found.mockImplementation(() => pending.promise)
  await open()
  assert.equal(latest.status, 'confirmed')
  assert.equal(found.mock.calls.length, 1)
  assert.equal(verified.mock.calls.length, 0)
  React.act(() => latest.closeCheckout())
  await React.act(async () => pending.resolve())
  await tick(60_000)
  assert.equal(latest.status, 'idle')
  assert.equal(verified.mock.calls.length, 0)
  assert.equal(lookup.mock.calls.length, 1)
})
test('checks an older valid payment after the newest candidate fails receipt validation', async () => {
  lookup = vi.fn(async (_reference, config) =>
    [
      { signature: junk, err: null },
      { signature: paid, err: null },
    ].slice(0, config.limit),
  )
  fetchTransaction = vi.fn(async (signature) => transaction(signature === paid))
  await open()
  assert.equal(latest.status, 'confirmed')
  assert.equal(latest.signature, paid)
  assert.deepEqual(
    fetchTransaction.mock.calls.map((call) => call[0]),
    [junk, paid],
  )
  assert.equal(found.mock.calls.length, 1)
})
test('paginates past ten invalid candidates to find the real receipt', async () => {
  const invalid = [...'23456789AB'].map((last) => ({ signature: '1'.repeat(63) + last, err: null }))
  lookup = vi.fn(async (_reference, config) =>
    (config.before ? [{ signature: paid, err: null }] : invalid).slice(0, config.limit),
  )
  fetchTransaction = vi.fn(async (signature) => transaction(signature === paid))
  await open()
  assert.equal(latest.status, 'confirmed')
  assert.equal(lookup.mock.calls.length, 2)
  assert.equal(lookup.mock.calls[1][1].before, invalid.at(-1).signature)
})
test('skips a failed chain transaction before checking a valid candidate', async () => {
  lookup = vi.fn(async () => [
    { signature: junk, err: { InstructionError: [0, 'error'] } },
    { signature: paid, err: null },
  ])
  await open()
  assert.equal(latest.status, 'confirmed')
  assert.equal(fetchTransaction.mock.calls.length, 1)
  assert.equal(fetchTransaction.mock.calls[0][0], paid)
})

test('a not-yet-indexed candidate cannot hide an older valid receipt on the same page', async () => {
  lookup = vi.fn(async (_reference, config) =>
    [
      { signature: junk, err: null },
      { signature: paid, err: null },
    ].slice(0, config.limit),
  )
  fetchTransaction = vi.fn(async (signature) => (signature === junk ? null : transaction()))
  await open()
  assert.equal(latest.status, 'confirmed')
  assert.equal(latest.signature, paid)
  assert.equal(lookup.mock.calls.length, 1)
  assert.deepEqual(
    fetchTransaction.mock.calls.map((call) => call[0]),
    [junk, paid],
  )
  assert.equal(verified.mock.calls.length, 1)
})

test('not-yet-indexed candidates cannot hide a valid receipt on the next page', async () => {
  const missing = [...'23456789AB'].map((last) => ({ signature: '1'.repeat(63) + last, err: null }))
  lookup = vi.fn(async (_reference, config) =>
    (config.before ? [{ signature: paid, err: null }] : missing).slice(0, config.limit),
  )
  fetchTransaction = vi.fn(async (signature) => (signature === paid ? transaction() : null))
  await open()
  assert.equal(latest.status, 'confirmed')
  assert.equal(latest.signature, paid)
  assert.equal(lookup.mock.calls.length, 2)
  assert.equal(fetchTransaction.mock.calls.length, 11)
  assert.equal(lookup.mock.calls[1][1].before, missing.at(-1).signature)
})

test('an RPC error for one candidate cannot hide a readable older valid receipt', async () => {
  lookup = vi.fn(async (_reference, config) =>
    [
      { signature: junk, err: null },
      { signature: paid, err: null },
    ].slice(0, config.limit),
  )
  fetchTransaction = vi.fn(async (signature) => {
    if (signature === junk) throw new Error('Transaction lookup failed')
    return transaction()
  })
  await open()
  assert.equal(latest.status, 'confirmed')
  assert.equal(latest.signature, paid)
  assert.equal(latest.error, null)
  assert.equal(lookup.mock.calls.length, 1)
  assert.equal(fetchTransaction.mock.calls.length, 2)
})
test('keeps polling after invalid candidates rather than failing the order', async () => {
  let first = true
  lookup = vi.fn(async () => {
    const signature = first ? junk : paid
    first = false
    return [{ signature, err: null }]
  })
  fetchTransaction = vi.fn(async (signature) => transaction(signature === paid))
  await open()
  assert.equal(latest.status, 'pending')
  assert.equal(verified.mock.calls.length, 0)
  await tick()
  assert.equal(latest.status, 'confirmed')
})
test('retries delayed indexing without replacing the payment reference', async () => {
  let first = true
  fetchTransaction = vi.fn(async () => {
    if (first) {
      first = false
      return null
    }
    return transaction()
  })
  await open()
  assert.equal(latest.status, 'pending')
  assert.equal(verified.mock.calls.length, 0)
  await tick()
  assert.equal(latest.status, 'confirmed')
  assert.equal(latest.paymentRequest.reference, reference)
})
test('recovers from an RPC failure without confirming or generating another checkout', async () => {
  let first = true
  fetchTransaction = vi.fn(async () => {
    if (first) {
      first = false
      throw new Error('RPC unavailable')
    }
    return transaction()
  })
  await open()
  assert.equal(latest.status, 'unavailable')
  assert.equal(latest.error.message, 'RPC unavailable')
  assert.equal(verified.mock.calls.length, 0)
  await tick(4000)
  assert.equal(latest.status, 'confirmed')
  assert.equal(latest.error, null)
  assert.equal(createQr.mock.calls.length, 1)
})
test('ignores signatures returned after checkout closes', async () => {
  const pending = deferred()
  lookup = vi.fn(() => pending.promise)
  await open()
  React.act(() => {
    latest.closeCheckout()
  })
  await React.act(async () => {
    pending.resolve([{ signature: paid, err: null }])
  })
  assert.equal(latest.status, 'idle')
  assert.equal(fetchTransaction.mock.calls.length, 0)
  assert.equal(verified.mock.calls.length, 0)
})
test('does not confirm or call success after checkout closes during verification', async () => {
  const pending = deferred()
  fetchTransaction = vi.fn(() => pending.promise)
  await open()
  assert.equal(latest.status, 'verifying')
  React.act(() => {
    latest.closeCheckout()
  })
  await React.act(async () => {
    pending.resolve(transaction())
  })
  assert.equal(latest.isOpen, false)
  assert.equal(latest.status, 'idle')
  assert.equal(latest.signature, null)
  assert.equal(found.mock.calls.length, 0)
  assert.equal(verified.mock.calls.length, 0)
})
test('does not execute success callbacks after unmounting during verification', async () => {
  const pending = deferred()
  fetchTransaction = vi.fn(() => pending.promise)
  await open()
  await unmount()
  await React.act(async () => {
    pending.resolve(transaction())
  })
  assert.equal(found.mock.calls.length, 0)
  assert.equal(verified.mock.calls.length, 0)
})
test('an old verification cannot confirm a newly opened checkout', async () => {
  const pending = deferred()
  fetchTransaction = vi.fn(() => pending.promise)
  await open()
  React.act(() => {
    latest.closeCheckout()
  })
  lookup = vi.fn(async () => [])
  await open()
  await React.act(async () => {
    pending.resolve(transaction())
  })
  assert.equal(latest.isOpen, true)
  assert.equal(latest.status, 'pending')
  assert.equal(latest.signature, null)
  assert.equal(verified.mock.calls.length, 0)
})
test('closing during QR generation cannot restore a stale payment request', async () => {
  const pending = deferred()
  createQr = vi.fn(() => pending.promise)
  let opening
  await React.act(async () => {
    opening = latest.openCheckout(1)
  })
  React.act(() => {
    latest.closeCheckout()
  })
  await React.act(async () => {
    pending.resolve({ url: new URL('https://example.com'), qr: '<svg />' })
    await opening
  })
  assert.equal(latest.status, 'idle')
  assert.equal(latest.paymentRequest, null)
  assert.equal(lookup.mock.calls.length, 0)
})
test('queued polling timers cannot query again after close', async () => {
  lookup = vi.fn(async () => [])
  await open()
  React.act(() => {
    latest.closeCheckout()
  })
  await tick(10_000)
  assert.equal(lookup.mock.calls.length, 1)
  assert.equal(latest.status, 'idle')
})
