/**
 * @typedef {{ owner?: string, mint: string, uiTokenAmount: { amount: string } }} TokenBalance
 * @typedef {{ meta: { err: unknown, preTokenBalances?: readonly TokenBalance[], postTokenBalances?: readonly TokenBalance[] } | null, transaction: { message: { accountKeys: readonly { pubkey: string }[] } } }} PaymentTransaction
 */

/**
 * @param {PaymentTransaction | null} transaction
 * @param {{ amount: bigint, recipient: string, mint: string, reference: string }} expected
 */
export function verifyUsdcReceipt(transaction, expected) {
  if (!transaction) return { verified: false, error: 'Transaction not found' }
  if (!transaction.meta || transaction.meta.err !== null) {
    return { verified: false, error: 'Payment transaction failed' }
  }
  if (expected.amount <= 0n) return { verified: false, error: 'Payment amount must be positive' }
  if (!transaction.transaction.message.accountKeys.some((key) => key.pubkey === expected.reference)) {
    return { verified: false, error: 'Payment reference does not match' }
  }
  const { preTokenBalances: pre, postTokenBalances: post } = transaction.meta
  if (!Array.isArray(pre) || !Array.isArray(post)) {
    return { verified: false, error: 'Payment token balances are unavailable' }
  }

  try {
    /** @param {readonly TokenBalance[]} balances */
    const total = (balances) =>
      balances.reduce((sum, balance) => {
        if (balance.mint !== expected.mint) return sum
        if (!balance.owner) throw new Error('Payment token owner is unavailable')
        if (balance.owner !== expected.recipient) return sum
        const amount = balance.uiTokenAmount.amount
        if (typeof amount !== 'string' || !/^[0-9]+$/.test(amount)) {
          throw new Error('Payment token balance is invalid')
        }
        return sum + BigInt(amount)
      }, 0n)

    // Sum all merchant accounts on each side, including accounts closed by this transaction.
    const received = total(post) - total(pre)
    return received >= expected.amount
      ? { verified: true }
      : { verified: false, error: 'Payment amount, recipient or mint does not match' }
  } catch {
    return { verified: false, error: 'Payment token balances could not be verified' }
  }
}

/**
 * @param {() => Promise<PaymentTransaction | null>} fetchTransaction
 * @param {{ amount: bigint, recipient: string, mint: string, reference: string }} expected
 */
export async function verifyUsdcPayment(fetchTransaction, expected) {
  try {
    const transaction = await fetchTransaction()
    return { ...verifyUsdcReceipt(transaction, expected), rpcError: false }
  } catch (error) {
    return {
      verified: false,
      rpcError: true,
      error: error instanceof Error ? error.message : 'Unable to verify payment',
    }
  }
}
