'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { EventCard } from '@/components/EventCard';
import { ErrorMsg } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { SPORT_OPTIONS, type Organizer, type PichangaEvent } from '@/lib/types';

export default function Home() {
  const { user, organizers: myOrganizers } = useAuth();
  const [events, setEvents] = useState<PichangaEvent[] | null>(null);
  const [organizers, setOrganizers] = useState<Organizer[]>([]);
  const [sport, setSport] = useState('');
  const [organizerId, setOrganizerId] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Organizer[]>('/organizers').then(setOrganizers).catch(() => undefined);
  }, []);

  useEffect(() => {
    const q = new URLSearchParams();
    if (sport) q.set('sport', sport);
    if (organizerId) q.set('organizerId', organizerId);
    api<PichangaEvent[]>(`/events?${q}`)
      .then((r) => {
        setEvents(r);
        setError(null);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'No se pudo conectar con el servidor'));
  }, [sport, organizerId]);

  return (
    <div className="space-y-4">
      <section
        aria-labelledby="hero"
        className="relative overflow-hidden rounded-3xl bg-court px-6 py-8 text-snow sm:px-9 sm:py-10"
      >
        {/* Líneas de cancha decorativas */}
        <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full border-[6px] border-white/10" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -right-4 h-56 w-56 rounded-full border-[6px] border-brand-500/30" />
        <p className="relative text-sm font-bold uppercase tracking-widest text-brand-300">Básquetbol callejero · Lima</p>
        <h1 id="hero" className="relative mt-2 text-5xl font-extrabold leading-none text-snow sm:text-6xl">
          Arma tu pichanga.
          <br />
          <span className="text-brand-400">Juega sin líos.</span>
        </h1>
        <p className="relative mt-3 max-w-md text-base text-stone-200">
          Reserva tu cupo, paga con Yape o Plin y entra a la cancha con equipos parejos y marcador en vivo.
        </p>
        <div className="relative mt-5 flex flex-wrap gap-3">
          {user ? (
            <a href="#proximas" className="btn-primary">
              Ver pichangas
            </a>
          ) : (
            <>
              <Link href="/register" className="btn-primary">
                Crear mi cuenta
              </Link>
              <Link href="/login" className="btn-ghost !border-snow/30 !bg-transparent !text-snow hover:!bg-snow/10">
                Ya tengo cuenta
              </Link>
            </>
          )}
        </div>
      </section>

      {myOrganizers && myOrganizers.length > 0 && (
        <div className="card flex flex-wrap items-center justify-between gap-2 border-brand-200 bg-brand-50">
          <span className="text-sm font-medium">Eres organizador: gestiona tus pichangas.</span>
          <Link href="/events/mine" className="btn-primary">
            Mis pichangas
          </Link>
        </div>
      )}
      <h2 id="proximas" className="scroll-mt-20 text-3xl font-bold uppercase tracking-wide">
        Próximas pichangas
      </h2>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="f-sport" className="label">Deporte</label>
          <select id="f-sport" className="input" value={sport} onChange={(e) => setSport(e.target.value)}>
            <option value="">Todos</option>
            {SPORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="f-org" className="label">Organizador</label>
          <select id="f-org" className="input" value={organizerId} onChange={(e) => setOrganizerId(e.target.value)}>
            <option value="">Todos</option>
            {organizers.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        </div>
      </div>
      <ErrorMsg error={error} />
      {!events && !error && <p className="text-stone-500">Cargando…</p>}
      {events?.length === 0 && <p className="text-stone-500">Por ahora no hay pichangas con esos filtros. ¡Prueba con otro deporte u organizador!</p>}
      <ul className="space-y-3">
        {events?.map((e) => (
          <li key={e.id}>
            <EventCard e={e} />
          </li>
        ))}
      </ul>
    </div>
  );
}
