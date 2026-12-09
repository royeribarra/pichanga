'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { EventFields, readCommon } from '@/components/EventFields';
import { ErrorMsg, Field } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

// Lunes a domingo; el valor es el día de la semana de JavaScript (0 = domingo).
const DAYS: { value: number; label: string }[] = [
  { value: 1, label: 'Lun' },
  { value: 2, label: 'Mar' },
  { value: 3, label: 'Mié' },
  { value: 4, label: 'Jue' },
  { value: 5, label: 'Vie' },
  { value: 6, label: 'Sáb' },
  { value: 0, label: 'Dom' },
];

interface SeriesResult {
  createdCount: number;
  alreadyExisted: number;
  skippedPast: number;
}

/** Programa varios horarios a la vez: horas x días de la semana x próximos N días (hora de Lima). */
export default function SeriesPage() {
  const { user, organizers: all, loading } = useAuth();
  const mine = all?.filter((o) => o.active !== false) ?? (all === null ? null : []);
  const router = useRouter();
  const [slots, setSlots] = useState<string[]>(['21:00', '22:00']);
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SeriesResult | null>(null);

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(null);
    setResult(null);
    const validSlots = [...new Set(slots.filter(Boolean))];
    if (validSlots.length === 0) return setError('Agrega al menos un horario');
    if (days.length === 0) return setError('Elige al menos un día');
    setBusy(true);
    try {
      const r = await api<SeriesResult>('/events/series', {
        method: 'POST',
        body: {
          ...readCommon(f, { series: true }),
          organizerId: f.get('organizerId') || undefined,
          slots: validSlots,
          days,
          startDate: f.get('startDate') || undefined,
          daysAhead: Number(f.get('daysAhead')),
        },
      });
      setResult(r);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error de conexión');
    } finally {
      setBusy(false);
    }
  }

  if (mine && mine.length === 0) {
    return (
      <div className="card space-y-2">
        <h1 className="text-3xl font-bold">Necesitas un organizador activo</h1>
        <Link href="/organizers" className="btn-primary">
          Ver organizadores
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="card space-y-4">
      <h1 className="text-3xl font-bold">Horarios que se repiten</h1>
      <p className="text-sm text-stone-600">
        Crea de una vez los eventos de varios días, por ejemplo fútbol de 9 a 10 pm y de 10 a 11 pm todos los días. Las horas son de Lima. Si repites la
        operación no se duplican los horarios que ya existen.
      </p>
      <ErrorMsg error={error} />
      {result && (
        <div role="status" className="space-y-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">
          <p>
            <strong>{result.createdCount}</strong> horario(s) creado(s).
            {result.alreadyExisted > 0 && ` ${result.alreadyExisted} ya existían.`}
            {result.skippedPast > 0 && ` ${result.skippedPast} se omitieron por ser horas pasadas.`}
          </p>
          <Link href="/events/mine" className="btn-primary">
            Ver mis pichangas
          </Link>
        </div>
      )}

      {mine && mine.length > 1 && (
        <Field label="Organizador (perteneces a varios)" id="organizerId">
          <select id="organizerId" name="organizerId" required className="input" defaultValue="">
            <option value="" disabled>
              Elige…
            </option>
            {mine.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </Field>
      )}

      <EventFields series defaultSport="FUTBOL" />

      <fieldset className="space-y-2 rounded-xl border border-stone-200 p-3">
        <legend className="px-1 text-sm font-bold">Horarios de inicio</legend>
        {slots.map((s, i) => (
          <div key={i} className="flex items-center gap-2">
            <label htmlFor={`slot-${i}`} className="sr-only">
              Hora de inicio {i + 1}
            </label>
            <input
              id={`slot-${i}`}
              type="time"
              required
              className="input !w-auto"
              value={s}
              onChange={(e) => setSlots(slots.map((x, j) => (j === i ? e.target.value : x)))}
            />
            {slots.length > 1 && (
              <button type="button" className="btn-ghost !px-3 !py-1" onClick={() => setSlots(slots.filter((_, j) => j !== i))}>
                Quitar
              </button>
            )}
          </div>
        ))}
        {slots.length < 6 && (
          <button type="button" className="btn-ghost" onClick={() => setSlots([...slots, ''])}>
            + Agregar horario
          </button>
        )}
      </fieldset>

      <fieldset className="space-y-2 rounded-xl border border-stone-200 p-3">
        <legend className="px-1 text-sm font-bold">Días</legend>
        <div className="flex flex-wrap gap-2">
          {DAYS.map((d) => (
            <label key={d.value} className="flex items-center gap-1.5 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={days.includes(d.value)}
                onChange={(e) => setDays(e.target.checked ? [...days, d.value] : days.filter((x) => x !== d.value))}
              />
              {d.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Desde (opcional, por defecto hoy)" id="startDate">
          <input id="startDate" name="startDate" type="date" className="input" />
        </Field>
        <Field label="Cuántos días programar" id="daysAhead">
          <select id="daysAhead" name="daysAhead" defaultValue="7" className="input">
            <option value="7">Próximos 7 días</option>
            <option value="14">Próximos 14 días</option>
          </select>
        </Field>
      </div>

      <button disabled={busy} className="btn-primary w-full">
        {busy ? 'Creando…' : 'Crear horarios'}
      </button>
    </form>
  );
}
