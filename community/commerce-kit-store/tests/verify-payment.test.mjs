import assert from 'node:assert/strict'
import { test } from 'vitest'
import { verifyUsdcPayment, verifyUsdcReceipt } from '../src/lib/verify-payment.mjs'

const recipient = '11111111111111111111111111111112'
const mint = '11111111111111111111111111111113'
const reference = '11111111111111111111111111111114'
const expected = { recipient, mint, reference, amount: 1_000_000n }
const balance = (amount, accountIndex = 1) => ({
  accountIndex,
  owner: recipient,
  mint,
  uiTokenAmount: { amount },
})
function transaction() {
  return {
    blockTime: 123n,
    transaction: { message: { accountKeys: [{ pubkey: reference }] } },
    meta: {
      err: null,
      preTokenBalances: [balance('5000000')],
      postTokenBalances: [balance('6000000')],
    },
  }
}
const verified = (tx) => verifyUsdcReceipt(tx, expected).verified

for (const version of ['legacy', 0, 1]) {
  test(`checks receipts independently of transaction version ${version}`, () => {
    assert.equal(verified({ ...transaction(), version }), true)
  })
}
test('queries the transaction only once before checking receipts', async () => {
  let calls = 0
  const result = await verifyUsdcPayment(async () => {
    calls++
    return transaction()
  }, expected)
  assert.equal(calls, 1)
  assert.equal(result.verified, true)
})
test('an RPC failure cannot confirm payment or silently repeat the query', async () => {
  let calls = 0
  const result = await verifyUsdcPayment(async () => {
    calls++
    throw new Error('RPC unavailable')
  }, expected)
  assert.equal(calls, 1)
  assert.deepEqual(result, { verified: false, rpcError: true, error: 'RPC unavailable' })
})
test('a transaction missing from the RPC remains unverified', async () => {
  assert.deepEqual(await verifyUsdcPayment(async () => null, expected), {
    verified: false,
    rpcError: false,
    error: 'Transaction not found',
  })
})

test('accepts the required net USDC payment', () => {
  assert.equal(verified(transaction()), true)
})
test('accepts overpayment', () => {
  const tx = transaction()
  tx.meta.postTokenBalances = [balance('7000000')]
  assert.equal(verified(tx), true)
})
test('accepts a newly created merchant token account', () => {
  const tx = transaction()
  tx.meta.preTokenBalances = []
  tx.meta.postTokenBalances = [balance('1000000')]
  assert.equal(verified(tx), true)
})
test('a block timestamp without a token transfer cannot confirm payment', () => {
  const tx = transaction()
  tx.meta.preTokenBalances = []
  tx.meta.postTokenBalances = []
  assert.equal(verified(tx), false)
})
test('an unchanged merchant balance cannot confirm payment', () => {
  const tx = transaction()
  tx.meta.postTokenBalances = [balance('5000000')]
  assert.equal(verified(tx), false)
})
test('rejects underpayment', () => {
  const tx = transaction()
  tx.meta.postTokenBalances = [balance('5999999')]
  assert.equal(verified(tx), false)
})
test('rejects a net debit', () => {
  const tx = transaction()
  tx.meta.postTokenBalances = [balance('4000000')]
  assert.equal(verified(tx), false)
})
test('rejects a failed transaction even with matching balances and a timestamp', () => {
  const tx = transaction()
  tx.meta.err = { InstructionError: [0, 'error'] }
  assert.equal(verified(tx), false)
})
test('rejects a missing transaction', () => {
  assert.equal(verified(null), false)
})
test('rejects missing transaction metadata', () => {
  assert.equal(verified({ ...transaction(), meta: null }), false)
})
test('requires the checkout reference', () => {
  const tx = transaction()
  tx.transaction.message.accountKeys = []
  assert.equal(verified(tx), false)
})
for (const field of ['owner', 'mint']) {
  test(`rejects payment to the wrong ${field}`, () => {
    const tx = transaction()
    tx.meta.postTokenBalances[0][field] = reference
    assert.equal(verified(tx), false)
  })
}
test('does not mistake an internal consolidation for a receipt when a merchant account closes', () => {
  const tx = transaction()
  tx.meta.postTokenBalances = [balance('5000000', 2)]
  assert.equal(verified(tx), false)
})
test('counts receipts when a merchant account closes', () => {
  const tx = transaction()
  tx.meta.postTokenBalances = [balance('6000000', 2)]
  assert.equal(verified(tx), true)
})
test('sums actual receipts across merchant token accounts', () => {
  const tx = transaction()
  tx.meta.postTokenBalances = [balance('5500000'), balance('500000', 2)]
  assert.equal(verified(tx), true)
})
test('does not count transfers in a different mint', () => {
  const tx = transaction()
  tx.meta.postTokenBalances = [balance('5000000'), { ...balance('1000000', 2), mint: reference }]
  assert.equal(verified(tx), false)
})
test('keeps token-balance arithmetic exact above the safe-number limit', () => {
  const tx = transaction()
  tx.meta.preTokenBalances = [balance('9007199254740993')]
  tx.meta.postTokenBalances = [balance('9007199255740993')]
  assert.equal(verified(tx), true)
})
for (const field of ['preTokenBalances', 'postTokenBalances']) {
  test(`rejects missing ${field}`, () => {
    const tx = transaction()
    delete tx.meta[field]
    assert.equal(verified(tx), false)
  })
}
for (const phase of ['preTokenBalances', 'postTokenBalances']) {
  test(`rejects unknown ownership in ${phase} instead of assuming a zero balance`, () => {
    const tx = transaction()
    delete tx.meta[phase][0].owner
    assert.equal(verified(tx), false)
  })
}
for (const phase of ['preTokenBalances', 'postTokenBalances']) {
  test.each(['', ' ', 'invalid', '-1', '+6000000', '0x600000', '6000000 ', 6000000, false])(
    `rejects invalid ${phase} amount %j`,
    (amount) => {
      const tx = transaction()
      tx.meta[phase][0].uiTokenAmount.amount = amount
      assert.equal(verifyUsdcReceipt(tx, expected).error, 'Payment token balances could not be verified')
    },
  )
}
for (const amount of [0n, -1n]) {
  test(`rejects nonpositive expected minor units ${amount}`, () => {
    assert.equal(verifyUsdcReceipt(transaction(), { ...expected, amount }).verified, false)
  })
}
