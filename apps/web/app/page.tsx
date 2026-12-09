'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { EventCard } from '@/components/EventCard';
import { currentPath, eventHref } from '@/lib/back';
import { Pagination } from '@/components/Pagination';
import { ErrorMsg } from '@/components/ui';
import { addDays, limaToday, shortDay, thisWeekend } from '@/lib/dates';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { SPORT_OPTIONS, type Organizer, type PichangaEvent } from '@/lib/types';

const PAGE_SIZE = 10;
type When = 'upcoming' | 'past';
interface Filters {
  when: When;
  sport: string;
  organizerId: string;
  /** Días de Lima AAAA-MM-DD, ambos incluidos. Vacío = sin límite. */
  from: string;
  to: string;
  page: number;
}
const EMPTY: Filters = { when: 'upcoming', sport: '', organizerId: '', from: '', to: '', page: 1 };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Filtros iniciales desde la URL: al volver de una pichanga se conserva la página y los filtros. */
function fromUrl(): Filters {
  const q = new URLSearchParams(window.location.search);
  const page = Number(q.get('page'));
  return {
    when: q.get('when') === 'past' ? 'past' : 'upcoming',
    sport: q.get('sport') ?? '',
    organizerId: q.get('organizer') ?? '',
    from: DATE_RE.test(q.get('from') ?? '') ? q.get('from')! : '',
    to: DATE_RE.test(q.get('to') ?? '') ? q.get('to')! : '',
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}
export default function Home() {
  const { user, organizers: myOrganizers } = useAuth();
  const [data, setData] = useState<{ items: PichangaEvent[]; total: number } | null>(null);
  const [organizers, setOrganizers] = useState<Organizer[]>([]);
  const [f, setF] = useState<Filters | null>(null);
  // Si el usuario eligió un solo deporte, la portada abre filtrada por él (hasta que cambie el filtro a mano).
  const [sportTouched, setSportTouched] = useState(false);
  const [autoSport, setAutoSport] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const onlySport = user?.sports?.length === 1 ? user.sports[0]?.sport : undefined;
  /** Cambia filtros; cualquier cambio que no sea de página vuelve a la página 1. */
  const update = (patch: Partial<Filters>) => setF((cur) => ({ ...(cur ?? EMPTY), page: 1, ...patch }));
  useEffect(() => {
    const initial = fromUrl();
    if (initial.sport) setSportTouched(true);
    setF(initial);
  }, []);
  useEffect(() => {
    if (f && !sportTouched && onlySport && !f.sport) {
      setAutoSport(onlySport);
      update({ sport: onlySport });
    }
  }, [onlySport, sportTouched, f]);
  useEffect(() => {
    api<Organizer[]>('/organizers').then(setOrganizers).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!f) return;
    const q = new URLSearchParams();
    if (f.sport) q.set('sport', f.sport);
    if (f.organizerId) q.set('organizerId', f.organizerId);
    if (f.from) q.set('from', f.from);
    if (f.to) q.set('to', f.to);
    q.set('when', f.when);
    // La URL refleja los filtros (sin recargar), así se pueden compartir y el botón atrás los conserva.
    const url = new URLSearchParams(q);
    url.delete('organizerId');
    if (f.organizerId) url.set('organizer', f.organizerId);
    if (f.when === 'upcoming') url.delete('when');
    if (f.page > 1) url.set('page', String(f.page));
    window.history.replaceState(null, '', url.size ? `?${url}` : window.location.pathname);
    q.set('page', String(f.page));
    q.set('pageSize', String(PAGE_SIZE));
    let stale = false;
    api<{ items: PichangaEvent[]; total: number }>(`/events?${q}`)
      .then((r) => {
        if (stale) return;
        setData(r);
        setError(null);
      })
      .catch((e) => !stale && setError(e instanceof ApiError ? e.message : 'No se pudo conectar con el servidor'));
    return () => {
      stale = true;
    };
  }, [f]);
  const today = limaToday();
  const quick: { label: string; range: [string, string] }[] = [
    { label: 'Hoy', range: [today, today] },
    { label: 'Mañana', range: [addDays(today, 1), addDays(today, 1)] },
    { label: 'Este finde', range: thisWeekend(today) },
    { label: 'Próximos 7 días', range: [today, addDays(today, 6)] },
  ];
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const when = f?.when ?? 'upcoming';
  const hasDates = !!(f?.from || f?.to);
  // Panel de filtros plegado por defecto; Próximas/Pasadas quedan siempre a la vista.
  const sportLabel = SPORT_OPTIONS.find((o) => o.value === f?.sport)?.label;
  const orgName = organizers.find((o) => o.id === f?.organizerId)?.name;
  const dateLabel = !hasDates
    ? null
    : f?.from && f.from === f.to
      ? shortDay(f.from)
      : `${f?.from ? shortDay(f.from) : '…'} – ${f?.to ? shortDay(f.to) : '…'}`;
  const summary = [sportLabel, orgName, dateLabel].filter((x): x is string => !!x);
  const activeCount = (f?.sport ? 1 : 0) + (f?.organizerId ? 1 : 0) + (hasDates ? 1 : 0);
  function clearFilters() {
    setSportTouched(true);
    setAutoSport(null);
    update({ sport: '', organizerId: '', from: '', to: '' });
  }
  function goToPage(page: number) {
    update({ page });
    document.getElementById('proximas')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  return (
    <div className="space-y-4">
      <section
        aria-labelledby="hero"
        className="relative overflow-hidden rounded-3xl bg-court px-6 py-8 text-snow sm:px-9 sm:py-10"
      >
        {/* Líneas de cancha decorativas */}
        <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full border-[6px] border-white/10" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -right-4 h-56 w-56 rounded-full border-[6px] border-brand-500/30" />
        <p className="relative text-sm font-bold uppercase tracking-widest text-brand-300">Deporte amateur · Lima</p>
        <h1 id="hero" className="relative mt-2 text-5xl font-extrabold leading-none text-snow sm:text-6xl">
          Arma tu pichanga.
          <br />
          <span className="text-brand-400">Juega sin líos.</span>
        </h1>
        <p className="relative mt-3 max-w-md text-base text-stone-200">
          Encuentra tu pichanga de básquet, fútbol y más, asegura tu cupo y sigue la lista y el marcador en vivo.
        </p>
        <div className="relative mt-5 flex flex-wrap gap-3">
          {/* Ingresar y Registrarme ya están en la cabecera: aquí van los atajos al contenido. */}
          <a href="#proximas" className="btn-primary">
            Ver pichangas
          </a>
          <Link href="/organizers" className="btn-ghost !border-snow/30 !bg-transparent !text-snow hover:!bg-snow/10">
            Organizadores
          </Link>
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
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 id="proximas" className="scroll-mt-20 text-3xl font-bold uppercase tracking-wide">
          {when === 'upcoming' ? 'Próximas pichangas' : 'Pichangas pasadas'}
          {data && <span className="ml-2 align-middle text-base font-semibold normal-case tracking-normal text-stone-600">({data.total})</span>}
        </h2>
        <div role="group" aria-label="Mostrar" className="flex gap-1">
          {(
            [
              ['upcoming', 'Próximas'],
              ['past', 'Pasadas'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              aria-pressed={when === key}
              // Cambiar entre próximas y pasadas limpia las fechas: un rango futuro no tiene pichangas pasadas.
              onClick={() => when !== key && update({ when: key, from: '', to: '' })}
              className={when === key ? 'btn-primary' : 'btn-ghost'}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          aria-expanded={filtersOpen}
          aria-controls="filtros"
          onClick={() => setFiltersOpen((o) => !o)}
          className="btn-ghost inline-flex items-center gap-2"
        >
          <span aria-hidden="true">⚙︎</span> Filtros
          {activeCount > 0 && (
            <span className="rounded-full bg-brand-500 px-2 text-xs font-bold text-ink">
              {activeCount}
              <span className="sr-only"> activos</span>
            </span>
          )}
          <span aria-hidden="true">{filtersOpen ? '▴' : '▾'}</span>
        </button>
        {!filtersOpen && summary.length > 0 && <span className="text-sm text-stone-600">{summary.join(' · ')}</span>}
        {activeCount > 0 && (
          <button type="button" onClick={clearFilters} className="text-sm font-semibold text-brand-700 underline">
            Limpiar filtros
          </button>
        )}
      </div>
      {filtersOpen && (
        <div id="filtros" className="card space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="f-sport" className="label">Deporte</label>
            <select
              id="f-sport"
              className="input"
              value={f?.sport ?? ''}
              onChange={(e) => {
                setSportTouched(true);
                setAutoSport(null);
                update({ sport: e.target.value });
              }}
            >
              <option value="">Todos</option>
              {SPORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-org" className="label">Organizador</label>
            <select id="f-org" className="input" value={f?.organizerId ?? ''} onChange={(e) => update({ organizerId: e.target.value })}>
              <option value="">Todos</option>
              {organizers.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </div>
        </div>
        <fieldset className="space-y-2">
          <legend className="label">Fechas</legend>
          {when === 'upcoming' && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Atajos de fecha">
              {quick.map((qk) => {
                const on = f?.from === qk.range[0] && f?.to === qk.range[1];
                return (
                  <button
                    key={qk.label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => update(on ? { from: '', to: '' } : { from: qk.range[0], to: qk.range[1] })}
                    className={`rounded-full border-2 px-3 py-1 text-sm font-bold transition ${
                      on ? 'border-brand-500 bg-brand-50 text-stone-900' : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    {qk.label}
                  </button>
                );
              })}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="f-from" className="text-xs font-semibold text-stone-600">
                Desde
              </label>
              <input
                id="f-from"
                type="date"
                className="input"
                value={f?.from ?? ''}
                min={when === 'upcoming' ? today : undefined}
                max={(when === 'past' ? today : undefined) ?? (f?.to || undefined)}
                onChange={(e) => update({ from: e.target.value, ...(f?.to && e.target.value > f.to && { to: e.target.value }) })}
              />
            </div>
            <div>
              <label htmlFor="f-to" className="text-xs font-semibold text-stone-600">
                Hasta
              </label>
              <input
                id="f-to"
                type="date"
                className="input"
                value={f?.to ?? ''}
                min={f?.from || (when === 'upcoming' ? today : undefined)}
                max={when === 'past' ? today : undefined}
                onChange={(e) => update({ to: e.target.value, ...(f?.from && e.target.value && e.target.value < f.from && { from: e.target.value }) })}
              />
            </div>
          </div>
          {hasDates && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-stone-600">
              {f?.from && f.from === f.to
                ? `Solo el ${shortDay(f.from)}.`
                : `${f?.from ? `Desde el ${shortDay(f.from)}` : 'Hasta'}${f?.to ? `${f?.from ? ' hasta' : ''} el ${shortDay(f.to)}` : ' en adelante'}.`}
              <button type="button" className="font-semibold text-brand-700 underline" onClick={() => update({ from: '', to: '' })}>
                Quitar fechas
              </button>
            </p>
          )}
        </fieldset>
        </div>
      )}
      {autoSport && f?.sport === autoSport && (
        <p className="text-sm text-stone-600">
          Te mostramos tu deporte. Toca «Limpiar filtros» para ver todos.
        </p>
      )}
      <ErrorMsg error={error} />
      {!data && !error && <p className="text-stone-500">Cargando…</p>}
      {data?.items.length === 0 && (
        <p className="text-stone-500">
          {when === 'upcoming'
            ? `Por ahora no hay pichangas próximas con esos filtros. ¡Prueba con ${hasDates ? 'otras fechas, ' : ''}otro deporte u organizador!`
            : 'No hay pichangas pasadas con esos filtros.'}
        </p>
      )}
      <ul className="space-y-3">
        {data?.items.map((e) => (
          <li key={e.id}>
            <EventCard e={e} href={eventHref(e.id, currentPath())} />
          </li>
        ))}
      </ul>
      <Pagination page={f?.page ?? 1} pages={pages} onChange={goToPage} />
    </div>
  );
}
