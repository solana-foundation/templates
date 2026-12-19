// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps, ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  busy: false,
  submitted: false,
  supportsV1: true,
  walletName: 'Test Wallet',
  onOpenChange: null as null | ((open: boolean) => void),
}))
vi.mock('../src/components/wallet-ui', () => ({ WalletUI: () => null }))
vi.mock('../src/components/app-explorer-link', () => ({ AppExplorerLink: () => null }))
vi.mock('../src/components/ui/dialog', () => {
  const Wrapper = ({ children }: { children: ReactNode }) => <div>{children}</div>
  return {
    Dialog: ({ children, onOpenChange }: { children: ReactNode; onOpenChange: (open: boolean) => void }) => {
      state.onOpenChange = onOpenChange
      return <div>{children}</div>
    },
    DialogContent: Wrapper,
    DialogHeader: Wrapper,
    DialogTitle: Wrapper,
    DialogDescription: Wrapper,
  }
})
import { HeadlessCheckoutDialog } from '../src/components/checkout/headless-checkout-dialog'

const paymentRequest = {
  url: new URL('https://example.com'),
  qr: '<svg aria-label="Payment QR code"></svg>',
  reference: 'checkout-reference',
  amount: 1,
  recipient: 'merchant',
}

beforeEach(() => {
  state.busy = false
  state.submitted = false
  state.supportsV1 = true
  state.walletName = 'Test Wallet'
  state.onOpenChange = null
})
afterEach(cleanup)

function setup(overrides: Partial<ComponentProps<typeof HeadlessCheckoutDialog>> = {}) {
  const onClose = vi.fn()
  render(
    <HeadlessCheckoutDialog
      isOpen
      onClose={onClose}
      amount={1}
      status="pending"
      paymentRequest={null}
      signature={null}
      error={null}
      verificationResult={null}
      walletPayment={{ ...state, error: null, pay: vi.fn() }}
      {...overrides}
    />,
  )
  return onClose
}

describe('payment-safe checkout dismissal', () => {
  it('allows cancelling before sending', () => {
    const close = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(close).toHaveBeenCalledOnce()
  })
  it.each(['busy', 'submitted'] as const)('blocks dismissal while %s', (field) => {
    state[field] = true
    const close = setup()
    expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true)
    act(() => state.onOpenChange?.(false))
    expect(close).not.toHaveBeenCalled()
  })
  it.each(['busy', 'submitted'] as const)('hides the QR while the wallet payment is %s', (field) => {
    state[field] = true
    setup({ paymentRequest })
    expect(screen.queryByLabelText('Payment QR code')).toBeNull()
    expect(screen.queryByText(/scan the QR code/i)).toBeNull()
    expect(screen.getByText(paymentRequest.reference)).toBeTruthy()
  })
  it('offers the QR again after a wallet rejection', () => {
    setup({ paymentRequest, walletPayment: { ...state, error: 'Payment rejected.', pay: vi.fn() } })
    expect(screen.getByLabelText('Payment QR code')).toBeTruthy()
  })
  it('does not bypass the guard through the verification error screen', () => {
    state.submitted = true
    const close = setup({ error: new Error('RPC temporarily unavailable'), status: 'unavailable', paymentRequest })
    expect(screen.queryByLabelText('Payment QR code')).toBeNull()
    expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    act(() => state.onOpenChange?.(false))
    expect(close).not.toHaveBeenCalled()
  })
  it('keeps the QR and reference visible during temporary verification errors', () => {
    setup({ error: new Error('RPC temporarily unavailable'), status: 'unavailable', paymentRequest })
    expect(screen.queryByText('Payment Failed')).toBeNull()
    expect(screen.getByText('Pay with Solana')).toBeTruthy()
    expect(screen.getByLabelText('Payment QR code')).toBeTruthy()
    expect(screen.getByText(paymentRequest.reference)).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('Retrying automatically')
    expect(screen.getByRole('alert').textContent).toContain('do not pay again')
    expect((screen.getByRole('button', { name: 'Pay with connected wallet' }) as HTMLButtonElement).disabled).toBe(true)
  })
  it('identifies unsupported wallet connections before requesting a payment', () => {
    state.walletName = 'Unsupported Test Wallet'
    state.supportsV1 = false
    setup({ paymentRequest })
    expect(screen.getByText('Unsupported Test Wallet · V1 unavailable')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('not reporting V1 support')
    expect((screen.getByRole('button', { name: 'Pay with connected wallet' }) as HTMLButtonElement).disabled).toBe(true)
  })
  it('reserves the failure screen for a failed checkout', () => {
    setup({ status: 'failed', error: new Error('Could not create payment request') })
    expect(screen.getByText('Payment Failed')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
  })
  it('allows dismissal once the payment is confirmed', () => {
    state.submitted = true
    const close = setup({ status: 'confirmed', signature: 'confirmed-signature' })
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(close).toHaveBeenCalledOnce()
  })
})
