import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import type { Session } from '@supabase/supabase-js'

const mocks = vi.hoisted(() => ({
  client: {},
  ready: true,
  wallet: { account: { address: 'WalletA' } },
  session: null as Session | null,
  listener: null as ((event: string, session: Session | null) => void) | null,
  getSession: vi.fn(),
  signOut: vi.fn(),
  unsubscribe: vi.fn(),
}))
vi.mock('@/components/provider', () => ({ useSolana: () => ({ client: mocks.client }) }))
vi.mock('@solana/kit-plugin-wallet/react', () => ({
  useConnectedWallet: () => mocks.wallet,
  useIsWalletReady: () => mocks.ready,
}))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      signOut: mocks.signOut,
      onAuthStateChange: (listener: typeof mocks.listener) => {
        mocks.listener = listener
        return { data: { subscription: { unsubscribe: mocks.unsubscribe } } }
      },
    },
  },
}))
import { AuthProvider, useAuth } from '../src/components/auth/auth-provider'

function session(accessToken = 'test-session'): Session {
  return {
    access_token: accessToken,
    user: {
      id: 'test-user',
      identities: [
        {
          provider: 'web3',
          identity_data: {
            sub: 'web3:solana:WalletA',
            custom_claims: { chain: 'solana', address: 'WalletA', network: '', domain: 'localhost:3000' },
          },
        },
      ],
    },
  } as unknown as Session
}

function Status() {
  const { loading, user } = useAuth()
  return <div data-testid="auth-state">{loading ? 'loading' : user ? 'authenticated' : 'signed out'}</div>
}

function Page() {
  return (
    <AuthProvider>
      <Status />
    </AuthProvider>
  )
}

beforeEach(() => {
  mocks.ready = true
  mocks.wallet = { account: { address: 'WalletA' } }
  mocks.session = session()
  mocks.listener = null
  mocks.getSession.mockReset().mockImplementation(async () => ({ data: { session: mocks.session }, error: null }))
  mocks.signOut.mockReset().mockImplementation(async () => {
    mocks.session = null
    mocks.listener?.('SIGNED_OUT', null)
    return { error: null }
  })
  mocks.unsubscribe.mockReset()
})
afterEach(cleanup)

test('restores a matching identity only after wallet restoration is ready', async () => {
  mocks.ready = false
  const page = render(<Page />)
  await waitFor(() => expect(mocks.getSession).toHaveBeenCalled())
  expect(screen.getByTestId('auth-state').textContent).toBe('loading')
  expect(mocks.signOut).not.toHaveBeenCalled()
  mocks.ready = true
  page.rerender(<Page />)
  await waitFor(() => expect(screen.getByTestId('auth-state').textContent).toBe('authenticated'))
  expect(mocks.signOut).not.toHaveBeenCalled()
  page.unmount()
  expect(mocks.unsubscribe).toHaveBeenCalledTimes(1)
})

test('keeps a refreshed matching session when an older initial-session read finishes late', async () => {
  let complete!: (result: { data: { session: null } }) => void
  mocks.getSession.mockImplementationOnce(() => new Promise((resolve) => (complete = resolve)))
  render(<Page />)
  await act(async () => {
    mocks.session = session('refreshed-test-session')
    mocks.listener?.('TOKEN_REFRESHED', mocks.session)
  })
  expect(screen.getByTestId('auth-state').textContent).toBe('authenticated')
  await act(async () => complete({ data: { session: null } }))
  expect(screen.getByTestId('auth-state').textContent).toBe('authenticated')
  expect(mocks.signOut).not.toHaveBeenCalled()
})

test('clears the previous session when the connected wallet changes', async () => {
  const page = render(<Page />)
  await waitFor(() => expect(screen.getByTestId('auth-state').textContent).toBe('authenticated'))
  mocks.wallet = { account: { address: 'WalletB' } }
  page.rerender(<Page />)
  await waitFor(() => expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' }))
  expect(screen.getByTestId('auth-state').textContent).toBe('signed out')
  expect(mocks.signOut).toHaveBeenCalledTimes(1)
})
