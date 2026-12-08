'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LocationLine } from '@/components/EventCard';
import { OrganizerAvatar } from '@/components/OrganizerAvatar';
import { SportIcon } from '@/components/SportIcon';
import { Badge, ErrorMsg, fmtDate } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { PichangaEvent } from '@/lib/types';

type MyEvent = PichangaEvent & { createdByMe: boolean; pendingProofs: number };

const GROUPS: { key: string; title: string; match: (e: MyEvent) => boolean }[] = [
  { key: 'activas', title: 'Activas', match: (e) => e.status === 'ABIERTO' || e.status === 'EN_CURSO' },
  { key: 'finalizadas', title: 'Finalizadas', match: (e) => e.status === 'FINALIZADO' },
  { key: 'canceladas', title: 'Canceladas', match: (e) => e.status === 'CANCELADO' },
];

const TONE = { ABIERTO: 'green', EN_CURSO: 'orange', FINALIZADO: 'stone', CANCELADO: 'red' } as const;

export default function MyEventsPage() {
  const { user, organizers, loading } = useAuth();
  const router = useRouter();
  const [events, setEvents] = useState<MyEvent[] | null>(null);
  const [onlyMine, setOnlyMine] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;
    api<MyEvent[]>('/events/mine')
      .then(setEvents)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Error de conexión'));
  }, [user]);

  if (!user || (organizers && organizers.length === 0)) {
    return organizers && organizers.length === 0 ? (
      <div className="card space-y-2">
        <h1 className="text-3xl font-bold">Mis pichangas</h1>
        <p className="text-sm text-stone-600">Esta sección es para organizadores. Si quieres organizar, solicita un organizador.</p>
        <Link href="/organizers" className="btn-primary">Ver organizadores</Link>
      </div>
    ) : (
      <p className="text-stone-500">Cargando…</p>
    );
  }

  const shown = (events ?? []).filter((e) => !onlyMine || e.createdByMe);
  const multiOrg = (organizers?.length ?? 0) > 1;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold">Mis pichangas</h1>
        <Link href="/events/new" className="btn-primary">Crear pichanga</Link>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="h-4 w-4" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
        Solo las que yo creé
      </label>

      <ErrorMsg error={error} />
      {!events && !error && <p className="text-stone-500">Cargando…</p>}
      {events && shown.length === 0 && (
        <p className="text-sm text-stone-500">
          {onlyMine ? 'Aún no has creado pichangas.' : 'Tus organizadores no tienen pichangas todavía.'}
        </p>
      )}

      {GROUPS.map((g) => {
        const list = shown.filter(g.match);
        if (list.length === 0) return null;
        return (
          <section key={g.key} aria-labelledby={`g-${g.key}`} className="space-y-3">
            <h2 id={`g-${g.key}`} className="font-semibold">
              {g.title} ({list.length})
            </h2>
            {list.map((e) => (
              <article key={e.id} className="card space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="flex items-center gap-2 font-medium">
                    <OrganizerAvatar id={e.organizer.id} name={e.organizer.name} logoVersion={e.organizer.logoVersion} size={32} />
                    <Link href={`/events/${e.id}`} className="hover:underline">
                      {e.title}
                    </Link>
                  </h3>
                  <Badge tone={TONE[e.status]}>{e.status === 'EN_CURSO' ? 'EN VIVO' : e.status}</Badge>
                </div>
                <LocationLine e={e} />
                <p className="text-sm text-stone-600">
                  <SportIcon sport={e.sport} label={e.sportLabel} /> · {fmtDate(e.startsAt)} · {e.taken}/{e.maxCapacity} cupos
                  {e.waitlist > 0 && ` · ${e.waitlist} en espera`}
                  {multiOrg && ` · ${e.organizer.name}`}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {e.createdByMe ? <Badge tone="blue">Creada por mí</Badge> : <Badge tone="stone">De mi organizador</Badge>}
                  {e.pendingProofs > 0 && (
                    <Badge tone="orange">
                      {e.pendingProofs} comprobante{e.pendingProofs > 1 ? 's' : ''} por validar
                    </Badge>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/events/${e.id}/host`} className="btn-primary">
                    Panel del host
                  </Link>
                  {(e.status === 'EN_CURSO' || e.status === 'FINALIZADO') && e.engineEnabled && (
                    <Link href={`/events/${e.id}/live`} className="btn-ghost">
                      {e.status === 'EN_CURSO' ? 'Mesa de control' : 'Resultados'}
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </section>
        );
      })}
    </div>
  );
}
