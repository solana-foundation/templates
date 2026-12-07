'use client'

import { RiCheckFill, RiCheckLine, RiErrorWarningFill, RiErrorWarningLine } from '@remixicon/react'
import { Alert } from '@solana/ui/alert'
import { Badge } from '@solana/ui/badge'
import { Button } from '@solana/ui/button'
import { icon } from '@solana/ui/icon'
import { Input } from '@solana/ui/input'
import { Spinner } from '@solana/ui/spinner'
import { useState, type FormEvent } from 'react'
import { routeError, sealedChat, verifyEnclave, type Enclave, type Message } from '@/lib/enclave'

// A message in the list. A reply keeps what its enclave was verified as, to show under it.
type Turn = Message & { enclave?: Enclave }

const CheckIcon = icon(RiCheckLine, RiCheckFill)
const ErrorIcon = icon(RiErrorWarningLine, RiErrorWarningFill)

export default function Chat() {
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [step, setStep] = useState('') // what is happening now; empty when idle
  const [error, setError] = useState('')

  async function send(event: FormEvent) {
    event.preventDefault()
    const text = draft.trim()
    if (!text || step) return
    const history: Turn[] = [...turns, { role: 'user', content: text }]
    setTurns(history)
    setDraft('')
    setError('')
    try {
      // Steps 1 and 2: the current attestation, fetched for every message and verified here before anything is encrypted.
      setStep('Verifying the enclave')
      const attestation = await fetch('/api/attestation')
      if (!attestation.ok) throw await routeError(attestation)
      const enclave = await verifyEnclave((await attestation.json()).bundle)

      const messages = history.map(({ role, content }) => ({ role, content }))
      const reply = await sealedChat(enclave, messages, setStep)
      setTurns([...history, { role: 'assistant', content: reply, enclave }])
    } catch (failure) {
      // Put the message back in the box, so it can be sent again.
      setTurns(turns)
      setDraft(text)
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setStep('')
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-lg">
      <section className="flex w-full max-w-sm flex-col gap-lg rounded-card border border-default p-lg text-strong">
        <header className="flex flex-col gap-1">
          <h1 className="type-heading-xl">Confidential chat</h1>
          <p className="type-body-sm text-subtle">
            Each message is encrypted in this browser to an enclave the page has just verified. The server only forwards
            ciphertext.
          </p>
        </header>

        <ol className="flex flex-col gap-sm empty:hidden">
          {turns.map((turn, index) => (
            <li
              key={index}
              className={
                turn.role === 'user'
                  ? 'ms-3xl self-end rounded-card bg-emphasized px-md py-sm'
                  : 'rounded-card border border-default px-md py-sm'
              }
            >
              <p className="type-body-md whitespace-pre-wrap">{turn.content}</p>
              {turn.enclave && (
                <div className="mt-sm flex items-start gap-2xs border-t border-separator pt-sm">
                  <Badge tone="success" icon={<CheckIcon aria-hidden />} />
                  <p className="break-all type-mono-xs text-subtle" title={turn.enclave.digest}>
                    Verified {turn.enclave.configRepo}
                    {turn.enclave.releaseTag && `@${turn.enclave.releaseTag}`} · digest{' '}
                    {turn.enclave.digest.slice(0, 16)}… · routed to {turn.enclave.host}
                  </p>
                </div>
              )}
            </li>
          ))}
        </ol>

        <div className="pt-3xl type-body-sm text-subtle">
          <div className="flex w-full flex-col gap-md">
            {step && (
              <p role="status" className="flex items-center gap-xs type-body-sm text-subtle">
                <Spinner className="size-icon-sm" />
                <span className="cap-trim">{step}…</span>
              </p>
            )}
            {error && (
              <Alert.Root tone="danger" role="alert">
                <ErrorIcon aria-hidden />
                <Alert.Description className="min-w-0 flex-1 type-body-sm">{error}</Alert.Description>
              </Alert.Root>
            )}
            <form onSubmit={send} className="flex w-full gap-2xs">
              <Input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                // Read-only while a message is in flight, so the catch above can put a failed message back without erasing
                // anything newer. Unlike disabled, it keeps the focus.
                readOnly={!!step}
                placeholder="Write a message"
                aria-label="Message"
                className="flex-1"
              />
              <Button type="submit" disabled={!!step || !draft.trim()}>
                Send
              </Button>
            </form>
          </div>
        </div>
      </section>
    </main>
  )
}
