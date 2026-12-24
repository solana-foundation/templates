import { getAddMemoInstruction } from '@solana-program/memo'
import {
  address,
  appendTransactionMessageInstruction,
  assertIsTransactionWithinSizeLimit,
  compileTransaction,
  createTransactionMessage,
  estimateResourceLimitsFactory,
  fillTransactionMessageProvisoryResourceLimits,
  getBase58Decoder,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  setTransactionMessageConfig,
} from '@solana/kit'
import {
  SolanaSignAndSendTransaction,
  SolanaSignMessage,
  type SolanaSignAndSendTransactionFeature,
  type SolanaSignMessageFeature,
} from '@solana/wallet-standard-features'
import type { IdentifierString, WalletAccount } from '@wallet-standard/base'

import { CHAIN } from './cluster'
import { client } from './rpc'
import { getWalletFeature, type SolanaWallet } from './wallet-store'

/** The active connection, as {@link WalletState.connected} holds it. */
type Connection = { account: WalletAccount; wallet: SolanaWallet }

/** Check the feature used to submit, not another signing feature on the same wallet. */
export function getMemoTransactionVersion({ account, wallet }: Connection): 0 | 1 | null {
  if (!account.features.includes(SolanaSignAndSendTransaction)) return null
  const feature = getWalletFeature<SolanaSignAndSendTransactionFeature[typeof SolanaSignAndSendTransaction]>(
    wallet,
    SolanaSignAndSendTransaction,
  )
  if (feature?.supportedTransactionVersions.includes(1)) return 1
  if (feature?.supportedTransactionVersions.includes(0)) return 0
  return null
}

function requireFeature<TFeature>(wallet: SolanaWallet, name: IdentifierString): TFeature {
  const feature = getWalletFeature<TFeature>(wallet, name)
  if (!feature) {
    throw new Error(`${wallet.name} does not implement ${name}.`)
  }
  return feature
}

/**
 * Signs arbitrary bytes with the connected account. Nothing reaches the network and no fee is paid.
 *
 * The account handed to the wallet is the very object the wallet published, straight out of
 * `wallet.accounts`. Wallets validate `input.account` against their own objects and reject anything
 * else, which is the trap a wrapper type would walk into here.
 */
export async function signMessage({ account, wallet }: Connection, message: string): Promise<string> {
  const feature = requireFeature<SolanaSignMessageFeature[typeof SolanaSignMessage]>(wallet, SolanaSignMessage)

  const [output] = await feature.signMessage({
    account,
    message: new TextEncoder().encode(message),
  })
  // The wallet controls how many outputs come back for one input, so an empty array is possible.
  // Naming it here beats letting destructuring report `Cannot destructure property 'signature'`.
  if (!output) {
    throw new Error(`${wallet.name} returned no signature.`)
  }

  return getBase58Decoder().decode(output.signature)
}

/**
 * The end-to-end path, and the one to copy when building something real.
 *
 * Kit does everything up to the wire format — the instruction from a program client, the fee payer,
 * the blockhash lifetime, the compile — and `solana:signAndSendTransaction` takes it from there.
 * Nothing in between needs a signer abstraction, because the feature takes bytes.
 *
 * Swap `getAddMemoInstruction(...)` for any other program client's instruction and the rest is
 * unchanged.
 */
export async function sendMemo(
  connection: Connection,
  memo: string,
  isCurrent: () => boolean = () => true,
): Promise<string> {
  const { account, wallet } = connection
  const version = getMemoTransactionVersion(connection)
  if (version === null) throw new Error(`${wallet.name} cannot send V0 or V1 transactions with this account.`)

  function assertCurrentConnection(): void {
    if (!isCurrent() || !wallet.accounts.includes(account)) {
      throw new Error('The wallet connection changed. Try again with the selected account.')
    }
    if (!account.chains.includes(CHAIN) || !wallet.chains.includes(CHAIN)) {
      throw new Error(`The connected account does not support ${CHAIN}.`)
    }
  }
  assertCurrentConnection()

  const { value: latestBlockhash } = await client.rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()

  let message = pipe(
    createTransactionMessage({ version }),
    (message) => setTransactionMessageFeePayer(address(account.address), message),
    (message) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, message),
    (message) => appendTransactionMessageInstruction(getAddMemoInstruction({ memo }), message),
  )

  if (message.version === 1) {
    const draft = fillTransactionMessageProvisoryResourceLimits({ ...message, version: 1 })
    assertIsTransactionWithinSizeLimit(compileTransaction(draft))
    const limits = await estimateResourceLimitsFactory({ rpc: client.rpc })(draft)
    if (
      !Number.isInteger(limits.computeUnitLimit) ||
      limits.computeUnitLimit <= 0 ||
      limits.computeUnitLimit > 1_400_000 ||
      limits.loadedAccountsDataSizeLimit === undefined ||
      !Number.isInteger(limits.loadedAccountsDataSizeLimit) ||
      limits.loadedAccountsDataSizeLimit <= 0 ||
      limits.loadedAccountsDataSizeLimit > 64 * 1024 * 1024
    ) {
      throw new Error('The RPC returned invalid transaction resource limits.')
    }
    message = setTransactionMessageConfig(
      {
        computeUnitLimit: Math.min(1_400_000, Math.ceil(limits.computeUnitLimit * 1.1)),
        loadedAccountsDataSizeLimit: Math.ceil(limits.loadedAccountsDataSizeLimit / 32_768) * 32_768,
      },
      draft,
    )
  }

  const transaction = compileTransaction(message)
  assertIsTransactionWithinSizeLimit(transaction)
  assertCurrentConnection()
  const feature = requireFeature<SolanaSignAndSendTransactionFeature[typeof SolanaSignAndSendTransaction]>(
    wallet,
    SolanaSignAndSendTransaction,
  )
  if (!feature.supportedTransactionVersions.includes(version)) {
    throw new Error('The wallet transaction capabilities changed. Try again.')
  }

  const [output] = await feature.signAndSendTransaction({
    account,
    chain: CHAIN,
    options: { commitment: 'confirmed' },
    // The wire format: the compiled message plus its signature slots, which the wallet fills in.
    transaction: new Uint8Array(getTransactionEncoder().encode(transaction)),
  })
  if (!output) {
    throw new Error(`${wallet.name} returned no signature.`)
  }

  return getBase58Decoder().decode(output.signature)
}
