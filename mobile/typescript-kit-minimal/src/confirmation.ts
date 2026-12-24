import { getSolanaErrorFromTransactionError, signature } from '@solana/kit'

import { client } from './rpc'

/** Wait for this signature only; one status lookup closes the already-confirmed race. */
export async function confirmTransaction(value: string, abortSignal: AbortSignal): Promise<bigint> {
  abortSignal.throwIfAborted()
  const controller = new AbortController()
  const cancel = () => controller.abort(abortSignal.reason)
  abortSignal.addEventListener('abort', cancel, { once: true })
  const timeout = setTimeout(() => {
    controller.abort(new DOMException('Transaction confirmation timed out.', 'TimeoutError'))
  }, 60_000)

  try {
    const transactionSignature = signature(value)
    const confirmedStatus = client.rpc
      .getSignatureStatuses([transactionSignature], { searchTransactionHistory: true })
      .send({ abortSignal: controller.signal })
      .catch((error: unknown) => ({ error }))
      .then((response) => {
        if ('error' in response) return response
        const statuses = response.value
        const status = statuses[0]
        if (status?.confirmationStatus !== 'confirmed' && status?.confirmationStatus !== 'finalized') return null
        if (status.err) throw getSolanaErrorFromTransactionError(status.err)
        return status.slot
      })

    const notification = (async () => {
      const notifications = await client.rpcSubscriptions
        .signatureNotifications(transactionSignature, { commitment: 'confirmed' })
        .subscribe({ abortSignal: controller.signal })
      controller.signal.throwIfAborted()
      for await (const result of notifications) return result
      throw new Error('The confirmation subscription ended before a result was received.')
    })()
    const notified = notification
      .catch(async (error: unknown) => {
        // A transport failure must not discard the independent HTTP confirmation.
        const slot = await confirmedStatus
        if (typeof slot === 'object' && slot !== null) throw slot.error
        if (slot === null) throw error
        return { context: { slot }, value: { err: null } }
      })
      .then((result) => {
        if (result.value.err) throw getSolanaErrorFromTransactionError(result.value.err)
        return result.context.slot
      })
    const alreadyConfirmed = confirmedStatus.then((slot) => (typeof slot === 'bigint' ? slot : notified))

    // Neither the one HTTP lookup nor cancellation may depend on WebSocket setup completing.
    const cancelled = new Promise<never>((_, reject) => {
      controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true })
    })
    return await Promise.race([notified, alreadyConfirmed, cancelled])
  } finally {
    clearTimeout(timeout)
    abortSignal.removeEventListener('abort', cancel)
    controller.abort()
  }
}
