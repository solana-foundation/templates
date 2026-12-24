import { SeekerConnectWalletName } from '@solana-mobile/seeker-connect-wallet-standard'
import { address, lamports } from '@solana/kit'

import { readBalance } from './balance'
import { confirmTransaction } from './confirmation'
import { formatError } from './format-error'
import { registerMobileWalletAdapter } from './register-mwa'
import { registerSeekerConnectWallet } from './register-seeker-connect'
import { client } from './rpc'
import { elements, IDLE, render, type ActionName, type ActionState, type AppState } from './view'
import { sendMemo, signMessage } from './wallet-actions'
import { createWalletStore, type SolanaWallet, type WalletState } from './wallet-store'

import './global.css'

const ONE_SOL = lamports(1_000_000_000n)

// Wallets have to join the wallet-standard registry before anything reads from it.
registerMobileWalletAdapter()
registerSeekerConnectWallet()

const store = createWalletStore()

const state: AppState = {
  actions: { airdrop: IDLE, connect: IDLE, 'send-memo': IDLE, 'sign-message': IDLE },
  balance: { error: null, lamports: null },
  wallet: store.getState(),
}

function update(changes: Partial<AppState>): void {
  Object.assign(state, changes)
  render(state)
}

function setAction(name: ActionName, changes: Partial<ActionState>): void {
  update({ actions: { ...state.actions, [name]: { ...state.actions[name], ...changes } } })
}

function requireConnection(): NonNullable<WalletState['connected']> {
  const { connected } = state.wallet
  if (!connected) {
    throw new Error('No wallet is connected.')
  }
  return connected
}

/** Cancel pending confirmations and discard late results when the connected account changes. */
let accountLifetime = new AbortController()

/**
 * Runs one action and reports its lifecycle into the state the render pass reads.
 *
 * This is the whole of what a mutation hook does for you: flip a flag, await, keep the result or
 * the error, render. Written out once it is a dozen lines, and every button shares it. `connect` is
 * the one action that changes the account itself, so it always reports.
 */
async function run(name: ActionName, action: () => Promise<string | null>): Promise<void> {
  const { signal } = accountLifetime
  const isCurrent = () => name === 'connect' || !signal.aborted
  setAction(name, { error: null, isRunning: true, result: null })
  try {
    const result = await action()
    if (!isCurrent()) return
    let minContextSlot: bigint | undefined
    if ((name === 'send-memo' || name === 'airdrop') && result) {
      // Keep the submitted signature visible even if confirmation cannot be verified.
      setAction(name, { result })
      try {
        minContextSlot = await confirmTransaction(result, signal)
      } catch (cause) {
        if (name === 'airdrop') {
          throw new Error('Airdrop confirmed, but could not verify the slot to refresh the balance.', { cause })
        }
        throw new Error('Transaction submitted. Check its signature before sending again. Confirmation failed', {
          cause,
        })
      }
    }
    if (isCurrent()) {
      setAction(name, { isRunning: false, result })
      if (minContextSlot !== undefined) refreshBalance(state.wallet.connected, minContextSlot)
    }
  } catch (error) {
    if (isCurrent()) {
      setAction(name, { error: formatError(error), isRunning: false })
    }
  }
}

let balanceRead: AbortController | undefined

function refreshBalance(connected: WalletState['connected'], minContextSlot?: bigint): void {
  balanceRead?.abort()
  balanceRead = undefined

  if (!connected) {
    return
  }

  const controller = new AbortController()
  balanceRead = controller
  update({ balance: { ...state.balance, error: null } })

  readBalance({
    abortSignal: controller.signal,
    address: address(connected.account.address),
    minContextSlot,
  })
    .then((value) => {
      if (!controller.signal.aborted) update({ balance: { error: null, lamports: value } })
    })
    .catch((error: unknown) => {
      if (!controller.signal.aborted) {
        update({ balance: { ...state.balance, error: formatError(error, 'Could not read the balance.') } })
      }
    })
}

store.subscribe((wallet) => {
  const sameAddress = wallet.connected?.account.address === state.wallet.connected?.account.address
  const sameWallet = wallet.connected?.wallet === state.wallet.connected?.wallet
  // Wallets can publish a fresh account object without changing the active address.
  if (sameWallet && sameAddress) {
    update({ wallet })
    return
  }
  accountLifetime.abort()
  accountLifetime = new AbortController()
  update({
    actions: { ...state.actions, airdrop: IDLE, 'send-memo': IDLE, 'sign-message': IDLE },
    balance: sameAddress ? state.balance : { error: null, lamports: null },
    wallet,
  })
  refreshBalance(wallet.connected)
})

function connectTo(wallet: SolanaWallet): Promise<void> {
  return run('connect', async () => {
    await store.connect(wallet)
    return null
  })
}

// One delegated listener for the whole wallet list, so rebuilding it attaches nothing new.
elements.walletList.addEventListener('click', (event) => {
  const name = (event.target as HTMLElement).closest<HTMLElement>('[data-wallet]')?.dataset.wallet
  const wallet = state.wallet.wallets.find((candidate) => candidate.name === name)
  if (wallet) {
    void connectTo(wallet)
  }
})

// The branded Seeker button connects the wallet that `registerSeekerConnectWallet` put in the
// registry, so it is the same `store.connect` the list above runs — Seeker Connect's own progress
// overlay and error dialog appear on top of it either way.
elements.seekerConnect.addEventListener('click', () => {
  const seeker = state.wallet.wallets.find(({ name }) => name === SeekerConnectWalletName)
  if (seeker) {
    void connectTo(seeker)
  }
})

elements.disconnect.addEventListener('click', () => {
  void store.disconnect()
})

elements.airdrop.addEventListener('click', () => {
  void run('airdrop', async () => {
    const { account } = requireConnection()
    const signature = await client.airdrop(address(account.address), ONE_SOL, accountLifetime.signal)
    if (!signature) throw new Error('No airdrop signature returned. Check your balance before trying again.')
    return signature
  })
})

elements.signMessage.addEventListener('click', () => {
  void run('sign-message', async () => {
    const signature = await signMessage(requireConnection(), elements.signMessageInput.value)
    return `Signature: ${signature}`
  })
})

elements.sendMemo.addEventListener('click', () => {
  void run('send-memo', () => {
    const connection = requireConnection()
    const { signal } = accountLifetime
    return sendMemo(connection, elements.sendMemoInput.value, () => {
      if (signal.aborted) return false
      const current = store.getState().connected
      return current?.wallet === connection.wallet && current.account === connection.account
    })
  })
})

// The buttons next to a text input follow what is typed, so a keystroke is a render too.
elements.sendMemoInput.addEventListener('input', () => render(state))
elements.signMessageInput.addEventListener('input', () => render(state))

update({ wallet: store.getState() })
