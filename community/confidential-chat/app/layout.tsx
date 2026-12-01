import './globals.css'

import { ModeScript } from '@solana/ui/mode-script'
import { GeistMono } from 'geist/font/mono'
import type { Metadata } from 'next'
import { Inter } from 'next/font/google'

import theme from '@/theme.config'

// The theme's fonts read these variables: inter for text, geist-mono for mono.
const inter = Inter({ display: 'swap', subsets: ['latin'], variable: '--font-inter' })

export const metadata: Metadata = {
  title: 'Confidential Chat',
  description: 'A chat encrypted in the browser to an attested enclave',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <ModeScript defaultMode={theme.modes.default} />
      </head>
      <body>{children}</body>
    </html>
  )
}
