import { paymentProxy, x402ResourceServer } from '@x402/next'
import { HTTPFacilitatorClient } from '@x402/core/server'
import type { Network } from '@x402/core/types'
import { createPaywall } from '@x402/paywall'
import { svmPaywall } from '@x402/paywall/svm'
import { SOLANA_DEVNET_CAIP2 } from '@x402/svm'
import { ExactSvmScheme } from '@x402/svm/exact/server'

const payTo = process.env.NEXT_PUBLIC_RECEIVER_ADDRESS as string
const network = process.env.NEXT_PUBLIC_NETWORK as Network
const facilitatorUrl = process.env.NEXT_PUBLIC_FACILITATOR_URL as string

const facilitatorClient = new HTTPFacilitatorClient({ url: facilitatorUrl })
const resourceServer = new x402ResourceServer(facilitatorClient).register(network, new ExactSvmScheme())

const paywall = createPaywall()
  .withNetwork(svmPaywall)
  .withConfig({
    appLogo: '/logos/x402-examples.png',
    appName: 'x402 Demo',
    testnet: network === SOLANA_DEVNET_CAIP2,
  })
  .build()

export const proxy = paymentProxy(
  {
    '/content/cheap': {
      accepts: [{ scheme: 'exact', price: '$0.01', network, payTo }],
      description: 'Access to cheap content',
    },
    '/content/expensive': {
      accepts: [{ scheme: 'exact', price: '$0.25', network, payTo }],
      description: 'Access to expensive content',
    },
  },
  resourceServer,
  undefined,
  paywall,
)

// Configure which paths the proxy should run on
export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (metadata files)
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
    '/', // Include the root path explicitly
  ],
}
