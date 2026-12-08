'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/** Rutas con tema "cancha" (oscuro): mesa de control en vivo y panel del host. */
const COURT_ROUTE = /^\/events\/[^/]+\/(live|host)\/?$/;

/**
 * Envuelve toda la app y aplica el tema según la ruta. Al ser un componente de cliente que usa
 * usePathname, el HTML del servidor ya sale con la clase correcta (sin parpadeo).
 */
export function ThemeShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const court = COURT_ROUTE.test(pathname);
  return <div className={`flex min-h-screen flex-col bg-paper text-stone-900 ${court ? 'court' : ''}`}>{children}</div>;
}
