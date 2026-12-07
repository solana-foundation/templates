# x402 Next.js Solana Template

**A simple Next.js starter template with x402 payment protocol integration for Solana.**

This template demonstrates a streamlined implementation of the x402 payment protocol using the `@x402/next` package (x402 v2), making it easy to add cryptocurrency payment gates to your Next.js applications.

> ⚠️ **Using on Mainnet?** This template is configured for testnet (devnet) by default, and the default facilitator (`https://x402.org/facilitator`) is testnet-only. To accept real payments on mainnet, set `NEXT_PUBLIC_NETWORK=solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp` and use a facilitator that supports Solana mainnet, such as the [Coinbase CDP facilitator](https://docs.cdp.coinbase.com/x402/seller/quickstart) (requires CDP API keys) or [PayAI](https://facilitator.payai.network) (no API key needed to start: set `NEXT_PUBLIC_FACILITATOR_URL=https://facilitator.payai.network`). More options are listed in the [x402 facilitator directory](https://docs.x402.org/dev-tools/facilitators). You don't need to configure a fee payer: `@x402/next` reads it from the facilitator. See [Going to Production](#going-to-production).

## Table of Contents

- [What is x402?](#what-is-x402)
- [Features](#features)
- [Getting Started](#getting-started)
- [How It Works](#how-it-works)
- [Project Structure](#project-structure)
- [Configuration](#configuration)
- [Usage](#usage)

---

## What is x402?

**x402** is an open payment protocol that uses HTTP status code **402 "Payment Required"** to enable seamless cryptocurrency payments for web content and APIs.

### Key Benefits

- **Direct Payments** - Accept cryptocurrency payments without third-party payment processors
- **No Accounts** - No user registration or authentication required
- **Blockchain-Verified** - Payments are verified directly on the Solana blockchain
- **Simple Integration** - Add payment gates to any Next.js route with a proxy
- **Flexible Pricing** - Set different prices for different content

### How It Works

```
1. User requests protected content
2. Server responds with 402 Payment Required
3. User makes payment with a crypto wallet
4. User proves payment with transaction signature
5. Server verifies on blockchain and grants access
```

---

## Features

- **x402 Payment Proxy** - Powered by the `@x402/next` package
- **Solana Integration** - Uses Solana blockchain for payment verification
- **Multiple Price Tiers** - Configure different prices for different routes
- **Session Management** - Automatic session handling after payment
- **Type-Safe** - Full TypeScript support
- **Next.js 16** - Built on the latest Next.js App Router

---

## Getting Started

### Prerequisites

- Node.js 20.9+ or Bun
- pnpm, npm, or yarn
- A Solana wallet address to receive payments

### Installation

```bash
# Clone or create from template
npx create-solana-dapp my-app --template x402-template

# Navigate to project
cd my-app

# Install dependencies
pnpm install

# Run development server
pnpm dev
```

Visit `http://localhost:3000` to see your app running.

### Test the Payment Flow

1. Navigate to `http://localhost:3000`
2. Click on "Access Cheap Content" or "Access Expensive Content"
3. You'll be presented with the x402 paywall, where you connect a Solana wallet
4. Complete the payment
5. Access is granted and you'll see the protected content

---

## How It Works

This template uses the `@x402/next` package, which provides a Next.js proxy that handles the entire payment flow.

### Proxy Configuration

The core of the payment integration is in `proxy.ts`:

```typescript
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

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)', '/'],
}
```

### What Happens Under the Hood

1. **Request Interception** - The proxy checks if the requested route requires payment
2. **Payment Check** - If the route is protected, the proxy checks the request for a valid payment
3. **402 Response** - If no valid payment, returns 402 with payment requirements
4. **Paywall** - Browsers get the x402 paywall page, where the user connects a wallet and pays
5. **Payment Verification** - After payment, transaction is verified on Solana blockchain via facilitator
6. **Session Creation** - Valid payment creates a session token
7. **Access Granted** - User can now access protected content

---

## Project Structure

```
x402-template/
├── proxy.ts                   # 🛡️  x402 payment proxy configuration
├── app/
│   ├── page.tsx              # 🏠 Homepage with links to protected content
│   ├── layout.tsx            # 📐 Root layout
│   ├── globals.css           # 🎨 Global styles
│   └── content/
│       └── [type]/
│           └── page.tsx      # 🔒 Protected content pages
├── components/
│   └── cats-component.tsx    # 🐱 Example content component
├── lib/                      # 📚 Utility functions (if needed)
├── public/                   # 📁 Static assets
└── package.json              # 📦 Dependencies
```

---

## Configuration

### Environment Variables

The template uses sensible defaults, but you can customize by creating a `.env.local` file:

```bash
# Your Solana wallet address (where payments go)
NEXT_PUBLIC_RECEIVER_ADDRESS=your_solana_address_here

# Network as a CAIP-2 id (devnet below; mainnet is solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp)
NEXT_PUBLIC_NETWORK=solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1

# Facilitator URL (service that verifies and settles payments)
# x402.org is testnet-only. For mainnet, use a facilitator that supports Solana mainnet,
# e.g. https://facilitator.payai.network (see https://docs.x402.org/dev-tools/facilitators)
NEXT_PUBLIC_FACILITATOR_URL=https://x402.org/facilitator
```

### Customizing Routes and Prices

Edit `proxy.ts` to add or modify protected routes:

```typescript
export const proxy = paymentProxy(
  {
    '/premium': {
      accepts: [{ scheme: 'exact', price: '$1.00', network, payTo }],
      description: 'Premium content access',
    },
    '/api/data': {
      accepts: [{ scheme: 'exact', price: '$0.05', network, payTo }],
      description: 'API data access',
    },
  },
  // ... rest of config
)
```

### Network Selection

x402 v2 identifies networks by their CAIP-2 id:

- `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1` - Devnet, for testing (use test tokens)
- `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp` - Mainnet, for production (real money!)

The v1 names (`solana-devnet`, `solana`) are not used in v2.

---

## Usage

### Creating Protected Content

Simply create pages under protected routes defined in your proxy:

```tsx
// app/content/premium/page.tsx
export default async function PremiumPage() {
  return (
    <div>
      <h1>Premium Content</h1>
      <p>This content requires payment to access.</p>
      {/* Your protected content here */}
    </div>
  )
}
```

### Adding New Price Tiers

1. Add the route configuration in `proxy.ts`
2. Create the corresponding page component
3. Users will automatically be prompted to pay when accessing the route

### Testing with Devnet

When using devnet:

- Payments use test tokens (no real money)
- Perfect for development and testing
- Get test tokens from [Solana Faucet](https://faucet.solana.com/)

### Going to Production

To accept real payments:

1. Set `NEXT_PUBLIC_NETWORK=solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`
2. Set `NEXT_PUBLIC_FACILITATOR_URL` to a facilitator that supports Solana mainnet (see the note at the top of this README). The testnet-only default does not support mainnet.
3. Update your wallet address to your production wallet
4. Test thoroughly before deploying!
5. Consider implementing additional security measures

> **Note:** the built-in browser paywall reads the payer's USDC balance through the public mainnet RPC (`https://api.mainnet-beta.solana.com`), which rejects requests from browsers with `403 Access forbidden`. On mainnet the paywall can fail at the balance step (see [#196](https://github.com/solana-foundation/templates/issues/196)). Non-browser clients that pay programmatically are not affected.

---

## Dependencies

This template uses minimal dependencies:

```json
{
  "dependencies": {
    "@solana/kit": "^8.5.0",
    "@x402/core": "^2.33.0",
    "@x402/next": "^2.33.0",
    "@x402/paywall": "^2.33.0",
    "@x402/svm": "^2.33.0",
    "next": "16.4.6",
    "react": "19.2.0",
    "react-dom": "19.2.0"
  }
}
```

- **next** - Next.js framework
- **react** / **react-dom** - React library
- **@x402/next** - x402 payment proxy (handles all payment logic)
- **@x402/core** - Facilitator client
- **@x402/svm** - Solana payment scheme (needs `@solana/kit`)
- **@x402/paywall** - Browser paywall UI

---

## Learn More

### x402 Protocol

- [x402 Specification](https://github.com/x402-foundation/x402) - Official protocol documentation
- [x402 Next Package](https://www.npmjs.com/package/@x402/next) - Proxy used in this template

### Solana

- [Solana Documentation](https://docs.solana.com/) - Official Solana docs
- [Solana Explorer](https://explorer.solana.com/) - View transactions on-chain

### Coinbase Developer

- [CDP Docs](https://docs.cdp.coinbase.com/) - Coinbase Developer documentation

---

## Troubleshooting

### Payment Not Working

1. Check that `NEXT_PUBLIC_RECEIVER_ADDRESS` is correct
2. Verify you're using the correct network (devnet vs mainnet)
3. Check browser console for errors

### 402 Errors Not Displaying

1. Check the matcher configuration in `proxy.ts`
2. Verify route paths match your page structure
3. Clear Next.js cache: `rm -rf .next && pnpm dev`

### Session Not Persisting

1. Check that cookies are enabled in your browser
2. Verify session token endpoint is configured
3. Check for CORS issues if using custom domains

### During installation, viewing `--silent --ignore-scripts` flag

1. If you are using npm with Node 20.9+ and pnpm is not yet installed, some required scripts may be skipped due to the flags used.
2. Although the project files are generated, you will need to install pnpm to ensure all scripts run correctly and fix the setup.
3. Clean any partial install and install pnpm:

```bash
rm -rf node_modules
rm -f package-lock.json pnpm-lock.yaml yarn.lock
pnpm install
```

---

## Support

For issues specific to this template, please open an issue on the repository.

For x402 protocol questions, refer to the [official documentation](https://github.com/x402-foundation/x402).

---

## License

MIT License - Feel free to use this template for your projects.

---

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

---

**Built with ❤️ from [Kronos](https://www.kronos.build/)**
