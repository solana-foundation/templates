import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import type { ReactNode } from 'react'
import './globals.css'

// One family for everything. Its width axis (62 to 125) does the work of a second typeface: narrow in the
// tables, wide in the price. Licence: app/fonts/OFL.txt
const archivo = localFont({
  src: './fonts/archivo.woff2',
  weight: '100 900',
  declarations: [{ prop: 'font-stretch', value: '62% 125%' }],
  variable: '--font-archivo',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Solana token page',
  description: 'Price, candles, trades, holders and risk checks for one Solana token.',
}

export const viewport: Viewport = { themeColor: '#1d1a2b', colorScheme: 'dark' }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>{children}</body>
    </html>
  )
}
