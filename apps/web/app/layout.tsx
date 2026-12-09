import '@fontsource-variable/nunito';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Footer } from '@/components/Footer';
import { Header } from '@/components/Header';
import { ThemeShell } from '@/components/ThemeShell';
import { AuthProvider } from '@/lib/auth';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pichanga · Deporte amateur en Lima',
  applicationName: 'Pichanga',
  appleWebApp: { capable: true, title: 'Pichanga', statusBarStyle: 'default' },
  icons: { apple: '/apple-touch-icon.png' },
  description: 'Encuentra y organiza pichangas de básquet, fútbol y más: cupos, listas de participantes, equipos balanceados y marcador en vivo.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#f97316' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>
        <AuthProvider>
          <ThemeShell>
            <Header />
            <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">{children}</main>
            <Footer />
          </ThemeShell>
        </AuthProvider>
      </body>
    </html>
  );
}
