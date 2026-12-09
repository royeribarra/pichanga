'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { ErrorMsg, Field } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import Link from 'next/link';
import { EventFields, readCommon } from '@/components/EventFields';
import type { PichangaEvent } from '@/lib/types';

export default function NewEventPage() {
  const { user, organizers: all, loading } = useAuth();
  const mine = all?.filter((o) => o.active !== false) ?? (all === null ? null : []);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const ev = await api<PichangaEvent>('/events', {
        method: 'POST',
        body: {
          ...readCommon(f),
          organizerId: f.get('organizerId') || undefined,
          startsAt: new Date(String(f.get('startsAt'))).toISOString(),
          streamUrl: f.get('streamUrl') || undefined,
        },
      });
      router.push(`/events/${ev.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error de conexión');
    } finally {
      setBusy(false);
    }
  }

  if (all && all.length > 0 && mine && mine.length === 0) {
    return (
      <div className="card space-y-2">
        <h1 className="text-3xl font-bold">Tu organizador está desactivado</h1>
        <p className="text-sm text-stone-600">No puedes crear pichangas nuevas mientras esté desactivado. Tus pichangas existentes siguen disponibles en "Mis pichangas". Habla con el administrador para reactivarlo.</p>
        <Link href="/events/mine" className="btn-primary">Mis pichangas</Link>
      </div>
    );
  }

  if (mine && mine.length === 0) {
    return (
      <div className="card space-y-3">
        <h1 className="text-3xl font-bold">Necesitas un organizador</h1>
        <p className="text-sm text-stone-600">
          Las pichangas las publica un organizador (por ejemplo, tu marca o grupo). Los organizadores los aprueba el administrador:
          coordina con él y envía tu solicitud.
        </p>
        <Link href="/organizers" className="btn-primary">Solicitar organizador</Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="card space-y-4">
      <h1 className="text-3xl font-bold">Nueva pichanga</h1>
      <p className="text-sm text-stone-600">
        ¿Juegas todos los días en los mismos horarios?{' '}
        <Link href="/events/series" className="font-semibold text-brand-700 underline">
          Programa varios horarios a la vez
        </Link>
        .
      </p>
      <ErrorMsg error={error} />
      {mine && mine.length > 1 ? (
        <Field label="Organizador (perteneces a varios)" id="organizerId">
          <select id="organizerId" name="organizerId" required className="input" defaultValue="">
            <option value="" disabled>Elige…</option>
            {mine.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        </Field>
      ) : (
        mine?.[0] && <p className="text-sm text-stone-600">Se publicará como <strong>{mine[0].name}</strong>.</p>
      )}
      <EventFields />
      <Field label="Fecha y hora de inicio" id="startsAt">
        <input id="startsAt" name="startsAt" type="datetime-local" required className="input" />
      </Field>
      <Field label="Enlace de la transmisión en vivo (TikTok, opcional)" id="streamUrl">
        <input id="streamUrl" name="streamUrl" type="url" pattern="https://.*" title="Debe empezar con https://" className="input" placeholder="https://www.tiktok.com/@tu_usuario/live" />
      </Field>
      <button disabled={busy} className="btn-primary w-full">
        {busy ? 'Creando…' : 'Crear pichanga'}
      </button>
    </form>
  );
}
