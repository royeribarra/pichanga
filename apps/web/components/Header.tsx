'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/auth';

export function Header() {
  const { user, organizers, loading, logout } = useAuth();
  return (
    <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/90 backdrop-blur">
      <nav aria-label="Principal" className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-1.5 font-display text-2xl font-extrabold uppercase tracking-wide text-brand-700">
          <span aria-hidden="true">🏀</span> Pichanga
        </Link>
        <div className="flex items-center gap-2 text-sm">
          <Link href="/organizers" className="hidden px-2 font-medium hover:underline sm:inline">
            Organizadores
          </Link>
          {loading ? null : user ? (
            <>
              {user.role === 'ADMIN' && (
                <Link href="/admin" className="btn-ghost">
                  Admin
                </Link>
              )}
              {organizers && organizers.length > 0 && (
                <>
                  <Link href="/events/mine" className="hidden px-2 font-medium hover:underline md:inline">
                    Mis pichangas
                  </Link>
                  {organizers.some((o) => o.active !== false) && (
                    <Link href="/events/new" className="btn-primary">
                      Crear pichanga
                    </Link>
                  )}
                </>
              )}
              <Link href="/profile" className="hidden font-medium text-stone-700 hover:underline sm:inline" aria-label="Mi perfil">
                {user.alias}
              </Link>
              <button onClick={logout} className="btn-ghost">
                Salir
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="btn-ghost">
                Ingresar
              </Link>
              <Link href="/register" className="btn-primary">
                Registrarme
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
