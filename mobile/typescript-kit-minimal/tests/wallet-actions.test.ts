import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  address,
  blockhash,
  decompileTransactionConfig,
  getAddressEncoder,
  getBase58Decoder,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
} from '@solana/kit'
import { SolanaSignAndSendTransaction } from '@solana/wallet-standard-features'
import type { WalletAccount } from '@wallet-standard/base'

const rpc = vi.hoisted(() => ({ blockhash: vi.fn(), simulation: vi.fn(), simulate: vi.fn() }))
vi.mock('../src/rpc', () => ({
  client: {
    rpc: {
      getLatestBlockhash: () => ({ send: rpc.blockhash }),
      simulateTransaction: (...args: unknown[]) => {
        rpc.simulate(...args)
        return { send: rpc.simulation }
      },
    },
  },
}))

import { getMemoTransactionVersion, sendMemo, signMessage } from '../src/wallet-actions'
import type { SolanaWallet } from '../src/wallet-store'

const signature = new Uint8Array(64).fill(1)
type Version = 'legacy' | 0 | 1
function connection(versions: Version[] = [0, 1]) {
  const account: WalletAccount = {
    address: '11111111111111111111111111111112',
    publicKey: new Uint8Array(getAddressEncoder().encode(address('11111111111111111111111111111112'))),
    chains: ['solana:devnet'],
    features: [SolanaSignAndSendTransaction, 'solana:signMessage'],
  }
  const send = vi.fn().mockResolvedValue([{ signature }])
  const sign = vi.fn().mockResolvedValue([{ signature }])
  const feature = { version: '1.0.0', supportedTransactionVersions: versions, signAndSendTransaction: send }
  const wallet: SolanaWallet = {
    name: 'Test Wallet',
    version: '1.0.0',
    icon: 'data:image/png;base64,',
    chains: ['solana:devnet'],
    accounts: [account],
    features: {
      'standard:connect': { version: '1.0.0', connect: async () => ({ accounts: [account] }) },
      [SolanaSignAndSendTransaction]: feature,
      'solana:signMessage': { version: '1.0.0', signMessage: sign },
    },
  }
  return { account, wallet, send, sign, feature }
}
function submitted(c: ReturnType<typeof connection>) {
  const input = c.send.mock.calls[0][0]
  const transaction = getTransactionDecoder().decode(input.transaction)
  return getCompiledTransactionMessageDecoder().decode(transaction.messageBytes)
}
beforeEach(() => {
  vi.clearAllMocks()
  rpc.blockhash.mockResolvedValue({
    value: { blockhash: blockhash('11111111111111111111111111111111'), lastValidBlockHeight: 100n },
  })
  rpc.simulation.mockResolvedValue({ value: { err: null, unitsConsumed: 1000n, loadedAccountsDataSize: 1000 } })
})

describe('wallet capabilities', () => {
  it.each([
    [[0, 1], 1],
    [[1], 1],
    [['legacy', 0], 0],
    [['legacy'], null],
    [[], null],
  ] as [Version[], 0 | 1 | null][])('selects the advertised sending version %j', (versions, expected) => {
    expect(getMemoTransactionVersion(connection(versions))).toBe(expected)
  })
  it('does not infer sending support from signTransaction', () => {
    const c = connection([0])
    Object.assign(c.wallet.features, { 'solana:signTransaction': { supportedTransactionVersions: [1] } })
    expect(getMemoTransactionVersion(c)).toBe(0)
  })
  it('requires the feature on the selected account', async () => {
    const c = connection()
    const withoutFeature = { ...c, account: { ...c.account, features: [] } }
    expect(getMemoTransactionVersion(withoutFeature)).toBeNull()
    await expect(sendMemo(withoutFeature, 'gm')).rejects.toThrow('cannot send')
    expect(rpc.blockhash).not.toHaveBeenCalled()
    expect(c.send).not.toHaveBeenCalled()
  })
})

describe('V1 preparation', () => {
  it('simulates unsigned V1 and sends measured limits with the original wallet account', async () => {
    const c = connection()
    expect(await sendMemo(c, 'gm')).toBe(getBase58Decoder().decode(signature))
    const message = submitted(c)
    expect(message.version).toBe(1)
    if (message.version !== 1) throw new Error('Expected V1')
    expect(decompileTransactionConfig(message.configMask, message.configValues)).toMatchObject({
      computeUnitLimit: 1100,
      loadedAccountsDataSizeLimit: 32768,
    })
    expect(message.numInstructions).toBe(1)
    expect(c.send.mock.calls[0][0].account).toBe(c.account)
    expect(c.send.mock.calls[0][0].chain).toBe('solana:devnet')
    expect(c.send.mock.calls[0][0].options).toEqual({ commitment: 'confirmed' })
    expect(c.send.mock.calls[0][0].transaction[0]).toBe(0x81)
    expect(rpc.simulate.mock.calls[0][1]).toMatchObject({
      encoding: 'base64',
      sigVerify: false,
      replaceRecentBlockhash: true,
    })
    expect(c.send).toHaveBeenCalledTimes(1)
  })
  it('preserves V0 without a V1 simulation when the wallet cannot sign V1', async () => {
    const c = connection([0])
    await sendMemo(c, 'gm')
    expect(submitted(c).version).toBe(0)
    expect(rpc.simulate).not.toHaveBeenCalled()
  })
  it('accepts a V1 memo larger than the V0 size limit', async () => {
    const c = connection([1])
    await sendMemo(c, 'x'.repeat(1500))
    expect(c.send.mock.calls[0][0].transaction.length).toBeGreaterThan(1232)
    expect(submitted(c).version).toBe(1)
  })
  it.each([
    [[0], 'x'.repeat(1500)],
    [[0], '😀'.repeat(500)],
    [[1], 'x'.repeat(5000)],
  ] as [Version[], string][])(
    'rejects oversized transactions for %j before prompting the wallet',
    async (versions, memo) => {
      const c = connection(versions)
      await expect(sendMemo(c, memo)).rejects.toThrow()
      expect(c.send).not.toHaveBeenCalled()
      expect(rpc.simulate).not.toHaveBeenCalled()
    },
  )
  it.each([
    { err: null, unitsConsumed: 1000n },
    { err: null, unitsConsumed: 0n, loadedAccountsDataSize: 1000 },
    { err: null, unitsConsumed: 1_400_001n, loadedAccountsDataSize: 1000 },
    { err: null, unitsConsumed: 1000n, loadedAccountsDataSize: 0 },
    { err: null, unitsConsumed: 1000n, loadedAccountsDataSize: 64 * 1024 * 1024 + 1 },
    { err: 'AccountNotFound', unitsConsumed: 1000n, loadedAccountsDataSize: 1000 },
  ])('rejects missing, invalid or failed estimates (case %#)', async (value) => {
    const c = connection()
    rpc.simulation.mockResolvedValueOnce({ value })
    await expect(sendMemo(c, 'gm')).rejects.toThrow()
    expect(c.send).not.toHaveBeenCalled()
  })
  it('does not fall back or prompt after an RPC failure', async () => {
    const c = connection()
    rpc.simulation.mockRejectedValueOnce(new Error('RPC unavailable'))
    await expect(sendMemo(c, 'gm')).rejects.toThrow()
    expect(c.send).not.toHaveBeenCalled()
  })
  it('caps the compute buffer and rounds account data within the maximum', async () => {
    const c = connection()
    rpc.simulation.mockResolvedValueOnce({
      value: { err: null, unitsConsumed: 1_400_000n, loadedAccountsDataSize: 64 * 1024 * 1024 },
    })
    await sendMemo(c, 'gm')
    const message = submitted(c)
    if (message.version !== 1) throw new Error('Expected V1')
    expect(decompileTransactionConfig(message.configMask, message.configValues)).toMatchObject({
      computeUnitLimit: 1_400_000,
      loadedAccountsDataSizeLimit: 64 * 1024 * 1024,
    })
  })
})

describe('connection changes and wallet responses', () => {
  it('checks the active connection again after resource estimation', async () => {
    const c = connection()
    let current = true
    rpc.simulation.mockImplementationOnce(async () => {
      current = false
      return { value: { err: null, unitsConsumed: 1000n, loadedAccountsDataSize: 1000 } }
    })
    await expect(sendMemo(c, 'gm', () => current)).rejects.toThrow('connection changed')
    expect(c.send).not.toHaveBeenCalled()
  })
  it('rechecks the advertised version after preparation', async () => {
    const c = connection()
    rpc.simulation.mockImplementationOnce(async () => {
      c.feature.supportedTransactionVersions = [0]
      return { value: { err: null, unitsConsumed: 1000n, loadedAccountsDataSize: 1000 } }
    })
    await expect(sendMemo(c, 'gm')).rejects.toThrow('capabilities changed')
    expect(c.send).not.toHaveBeenCalled()
  })
  it('rejects an account that is no longer authorized', async () => {
    const c = connection()
    await expect(sendMemo({ ...c, account: { ...c.account } }, 'gm')).rejects.toThrow('connection changed')
    expect(rpc.blockhash).not.toHaveBeenCalled()
  })
  it('propagates rejection without retrying or resubmitting', async () => {
    const c = connection()
    c.send.mockRejectedValueOnce(new Error('Rejected by user'))
    await expect(sendMemo(c, 'gm')).rejects.toThrow('Rejected by user')
    expect(c.send).toHaveBeenCalledTimes(1)
  })
  it('handles an empty response', async () => {
    const c = connection()
    c.send.mockResolvedValueOnce([])
    await expect(sendMemo(c, 'gm')).rejects.toThrow('returned no signature')
  })
  it('keeps arbitrary-message signing independent of transaction versions', async () => {
    const c = connection(['legacy'])
    expect(await signMessage(c, 'gm')).toBe(getBase58Decoder().decode(signature))
    expect(c.sign.mock.calls[0][0].account).toBe(c.account)
    expect(rpc.simulate).not.toHaveBeenCalled()
  })
})
