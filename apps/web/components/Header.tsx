'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Logo } from '@/components/Logo';
import { useAuth } from '@/lib/auth';
import { usePendingCount } from '@/lib/pending';
const ITEM = 'block w-full rounded-lg px-3 py-2 text-left font-medium hover:bg-stone-100';
/** Menú desplegable accesible: se cierra al navegar, con Esc o tocando fuera. */
function Dropdown({ trigger, label, className = '', children }: { trigger: (open: boolean) => ReactNode; label: (open: boolean) => string; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);
  return (
    <div ref={ref} className={`relative ${className}`}>
      <button type="button" aria-expanded={open} aria-controls={id} aria-label={label(open)} onClick={() => setOpen((o) => !o)} className="btn-ghost inline-flex items-center gap-1">
        {trigger(open)}
      </button>
      {open && (
        <div id={id} className="absolute right-0 top-full z-40 mt-2 w-56 rounded-2xl border border-stone-200 bg-white p-2 text-base shadow-lg">
          <ul className="space-y-1">{children}</ul>
        </div>
      )}
    </div>
  );
}
/**
 * Cabecera.
 * - Desde md: Organizadores, Mis partidos, Perfil, Crear pichanga y un menú con el alias (Mis pichangas, Admin, Salir).
 * - Celular y tablet chica: logo, la acción principal y un menú ☰ con todo lo demás.
 */
export function Header() {
  const { user, organizers, loading, logout } = useAuth();
  const isOrganizer = !!organizers && organizers.length > 0;
  const canCreate = !!organizers && organizers.some((o) => o.active !== false);
  const pending = usePendingCount(isOrganizer);
  const link = 'px-2 font-medium hover:underline';
  const accountItems = user && (
    <>
      {isOrganizer && (
        <li>
          <Link href="/events/review" className={`${ITEM} flex items-center justify-between gap-2`}>
            Comprobantes por revisar
            {!!pending && <span className="rounded-full bg-brand-500 px-2 text-xs font-bold text-ink">{pending}</span>}
          </Link>
        </li>
      )}
      {isOrganizer && (
        <li>
          <Link href="/events/mine" className={ITEM}>
            Mis pichangas <span className="block text-xs text-stone-500">las que organizas</span>
          </Link>
        </li>
      )}
      {user.role === 'ADMIN' && (
        <li>
          <Link href="/admin" className={ITEM}>
            Admin
          </Link>
        </li>
      )}
      <li className="border-t border-stone-200 pt-1">
        <button type="button" onClick={logout} className={ITEM}>
          Salir
        </button>
      </li>
    </>
  );
  return (
    <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/90 backdrop-blur">
      <nav aria-label="Principal" className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" aria-label="Pichanga, inicio" className="font-display text-2xl font-extrabold uppercase tracking-wide text-brand-700">
          <Logo size={34} compact />
        </Link>
        <div className="flex items-center gap-1 text-sm">
          <Link href="/organizers" className={`${link} hidden md:inline`}>
            Organizadores
          </Link>
          {loading ? null : user ? (
            <>
              <Link href="/events/joined" className={`${link} hidden md:inline`}>
                Mis partidos
              </Link>
              <Link href="/profile" className={`${link} hidden md:inline`}>
                Perfil
              </Link>
              {!!pending && (
                <Link
                  href="/events/review"
                  className="btn-ghost ml-1 inline-flex items-center gap-1 !px-3"
                  aria-label={`${pending} comprobante${pending > 1 ? 's' : ''} por revisar`}
                  title="Comprobantes por revisar"
                >
                  <span aria-hidden="true">🧾</span>
                  <span className="rounded-full bg-brand-500 px-1.5 text-xs font-bold text-ink">{pending}</span>
                </Link>
              )}
              {canCreate && (
                <Link href="/events/new" className="btn-primary ml-1">
                  Crear pichanga
                </Link>
              )}
              <Dropdown
                className="ml-1 hidden md:block"
                label={(o) => (o ? 'Cerrar menú de la cuenta' : `Menú de la cuenta ${user.alias}`)}
                trigger={(o) => (
                  <>
                    <span className="max-w-[7rem] truncate">{user.alias}</span>
                    <span aria-hidden="true">{o ? '▴' : '▾'}</span>
                  </>
                )}
              >
                {accountItems}
              </Dropdown>
            </>
          ) : (
            <>
              <Link href="/login" className="btn-ghost">
                Ingresar
              </Link>
              <Link href="/register" className="btn-primary ml-1">
                Registrarme
              </Link>
            </>
          )}
          {!loading && (
            <Dropdown
              className="ml-1 md:hidden"
              label={(o) => (o ? 'Cerrar menú' : 'Abrir menú')}
              trigger={(o) => (
                <span aria-hidden="true" className="text-lg leading-none">
                  {o ? '✕' : '☰'}
                </span>
              )}
            >
              <li>
                <Link href="/" className={ITEM}>
                  Pichangas
                </Link>
              </li>
              <li>
                <Link href="/organizers" className={ITEM}>
                  Organizadores
                </Link>
              </li>
              {user && (
                <>
                  <li>
                    <Link href="/events/joined" className={ITEM}>
                      Mis partidos
                    </Link>
                  </li>
                  <li>
                    <Link href="/profile" className={ITEM}>
                      Perfil <span className="text-sm text-stone-500">({user.alias})</span>
                    </Link>
                  </li>
                  {accountItems}
                </>
              )}
            </Dropdown>
          )}
        </div>
      </nav>
    </header>
  );
}
