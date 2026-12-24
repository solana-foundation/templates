import '@/styles/app.css';

import type { Metadata } from 'next';
import { ReactNode } from 'react';

import { Header } from '@/components/Header';
import { Providers } from '@/providers';

export const metadata: Metadata = {
  title: 'TUWA Starter (Next.js)',
  description: 'Wallet connect, wallet sign-in and transactions tracked to finalized, built on TUWA.',
  manifest: '/manifest.json',
  appleWebApp: {
    title: 'TUWA Starter (Next.js)',
  },
  icons: {
    icon: '/icon.svg',
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <Providers>
          <Header />
          {children}
        </Providers>
      </body>
    </html>
  );
}
