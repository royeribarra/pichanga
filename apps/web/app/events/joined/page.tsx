'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { EventCard } from '@/components/EventCard';
import { Pagination } from '@/components/Pagination';
import { ErrorMsg } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { eventHref } from '@/lib/back';
import type { PichangaEvent } from '@/lib/types';
type Joined = PichangaEvent;
/** "Mis partidos": pichangas en las que el jugador está o estuvo inscrito. */
export default function JoinedPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [when, setWhen] = useState<'upcoming' | 'past'>('upcoming');
  const [page, setPage] = useState(1);
  // La pestaña y la página viven en la URL (?tab=jugados&page=2): al volver de una pichanga se conservan.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('tab') === 'jugados') setWhen('past');
    const n = Number(q.get('page'));
    if (Number.isInteger(n) && n > 1) setPage(n);
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const q = new URLSearchParams();
    if (when === 'past') q.set('tab', 'jugados');
    if (page > 1) q.set('page', String(page));
    window.history.replaceState(null, '', q.size ? `?${q}` : window.location.pathname);
  }, [ready, when, page]);
  const [data, setData] = useState<{ items: Joined[]; total: number; pageSize: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);
  useEffect(() => {
    if (!user || !ready) return;
    let stale = false;
    setData(null);
    api<{ items: Joined[]; total: number; pageSize: number }>(`/events/joined?when=${when}&page=${page}`)
      .then((r) => !stale && (setData(r), setError(null)))
      .catch((e) => !stale && setError(e instanceof ApiError ? e.message : 'Error de conexión'));
    return () => {
      stale = true;
    };
  }, [user, ready, when, page]);
  if (!user) return <p className="text-stone-500">Cargando…</p>;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 id="mis-partidos" className="scroll-mt-20 text-3xl font-bold">
          Mis partidos {data && <span className="text-base font-semibold normal-case tracking-normal text-stone-600">({data.total})</span>}
        </h1>
        <div role="group" aria-label="Mostrar" className="flex gap-1">
          {(
            [
              ['upcoming', 'Próximos'],
              ['past', 'Jugados'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              aria-pressed={when === key}
              onClick={() => {
                setWhen(key);
                setPage(1);
              }}
              className={when === key ? 'btn-primary' : 'btn-ghost'}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <ErrorMsg error={error} />
      {!data && !error && <p className="text-stone-500">Cargando…</p>}
      {data?.items.length === 0 && (
        <div className="card space-y-2 text-sm text-stone-600">
          <p>{when === 'upcoming' ? 'No estás inscrito en ninguna pichanga próxima.' : 'Todavía no tienes pichangas jugadas.'}</p>
          <Link href="/" className="btn-primary">
            Buscar pichangas
          </Link>
        </div>
      )}
      <ul className="space-y-3">
        {data?.items.map((e) => (
          <li key={e.id}>
            <EventCard
              e={e}
              href={eventHref(e.id, `/events/joined${when === 'past' ? '?tab=jugados' : ''}${page > 1 ? `${when === 'past' ? '&' : '?'}page=${page}` : ''}`)}
            />
          </li>
        ))}
      </ul>
      <Pagination
        page={page}
        pages={pages}
        onChange={(p) => {
          setPage(p);
          document.getElementById('mis-partidos')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
      />
    </div>
  );
}
