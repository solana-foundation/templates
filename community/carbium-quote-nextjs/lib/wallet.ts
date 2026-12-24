import { useSyncExternalStore } from 'react'
import { createClient } from '@solana/kit'
import { walletSigner } from '@solana/kit-plugin-wallet'
import { useIsWalletReady } from '@solana/kit-plugin-wallet/react'

// Wallet Standard discovery on mainnet, for wallets that sign and send: the wallet submits the transaction itself.
export const client = createClient().use(
  walletSigner({
    chain: 'solana:mainnet',
    filter: (wallet) => wallet.features.includes('solana:signAndSendTransaction'),
  }),
)

const subscribe = () => () => {}

/** False on the server and until the last wallet is restored, so both renders match. */
export function useWalletReady(): boolean {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )
  return useIsWalletReady(client) && hydrated
}

export const shorten = (address: string) => `${address.slice(0, 4)}...${address.slice(-4)}`
export const explorerUrl = (path: string) => `https://explorer.solana.com${path}`
