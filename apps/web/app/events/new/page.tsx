'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { ErrorMsg, Field } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import Link from 'next/link';
import { SPORT_OPTIONS, type PichangaEvent } from '@/lib/types';

export default function NewEventPage() {
  const { user, organizers: all, loading } = useAuth();
  const mine = all?.filter((o) => o.active !== false) ?? (all === null ? null : []);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sport, setSport] = useState('BASQUETBOL');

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
          organizerId: f.get('organizerId') || undefined,
          sport: f.get('sport'),
          title: f.get('title'),
          startsAt: new Date(String(f.get('startsAt'))).toISOString(),
          durationMin: Number(f.get('durationMin')),
          locationName: f.get('locationName'),
          locationUrl: f.get('locationUrl'),
          streamUrl: f.get('streamUrl') || undefined,
          baseCapacity: Number(f.get('baseCapacity')),
          maxCapacity: Number(f.get('maxCapacity')),
          fee: Number(f.get('fee')),
          paymentInfo: f.get('paymentInfo'),
          paymentWindowMin: Number(f.get('paymentWindowMin')),
          tieBreak: f.get('tieBreak'),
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
      <Field label="Deporte" id="sport">
        <select id="sport" name="sport" className="input" value={sport} onChange={(e) => setSport(e.target.value)}>
          {SPORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}{o.available ? '' : ' (solo convocatoria y pagos)'}
            </option>
          ))}
        </select>
      </Field>
      {sport !== 'BASQUETBOL' && (
        <p role="note" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          La dinámica de juego (equipos, marcador, rotación) por ahora solo existe para básquetbol. Este evento gestionará cupos, pagos y check-in.
        </p>
      )}
      <Field label="Título" id="title">
        <input id="title" name="title" required minLength={3} maxLength={100} className="input" placeholder="Pichanga sábado - Parque Kennedy" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Fecha y hora de inicio" id="startsAt">
          <input id="startsAt" name="startsAt" type="datetime-local" required className="input" />
        </Field>
        <Field label="Duración estimada (min)" id="durationMin">
          <input id="durationMin" name="durationMin" type="number" min={15} max={480} defaultValue={120} required className="input" />
        </Field>
      </div>
      <Field label="Lugar (lo verán en el listado, sin entrar al evento)" id="locationName">
        <input id="locationName" name="locationName" required minLength={3} maxLength={120} className="input" placeholder="Parque Kennedy, Miraflores" />
      </Field>
      <Field label="Ubicación (link de Google Maps)" id="locationUrl">
        <input id="locationUrl" name="locationUrl" type="url" required className="input" placeholder="https://maps.google.com/..." />
      </Field>
      <Field label="Enlace de la transmisión en vivo (TikTok, opcional)" id="streamUrl">
        <input id="streamUrl" name="streamUrl" type="url" pattern="https://.*" title="Debe empezar con https://" className="input" placeholder="https://www.tiktok.com/@tu_usuario/live" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Cupo base (3 equipos de 5)" id="baseCapacity">
          <input id="baseCapacity" name="baseCapacity" type="number" min={10} max={20} defaultValue={15} required className="input" />
        </Field>
        <Field label="Cupo extendido (máx. 20)" id="maxCapacity">
          <input id="maxCapacity" name="maxCapacity" type="number" min={10} max={20} defaultValue={20} required className="input" />
        </Field>
        <Field label="Cuota por jugador (S/)" id="fee">
          <input id="fee" name="fee" type="number" min={0} step="0.5" defaultValue={10} required className="input" />
        </Field>
        <Field label="Ventana de pago (min)" id="paymentWindowMin">
          <input id="paymentWindowMin" name="paymentWindowMin" type="number" min={1} max={1440} defaultValue={15} required className="input" />
        </Field>
      </div>
      <Field label="Medios de pago (Yape, Plin, transferencia)" id="paymentInfo">
        <textarea id="paymentInfo" name="paymentInfo" required minLength={3} maxLength={500} rows={3} className="input" placeholder="Yape/Plin: 999 999 999 (Nombre Apellido)" />
      </Field>
      <Field label="Desempate si hay empate al acabar el tiempo" id="tieBreak">
        <select id="tieBreak" name="tieBreak" defaultValue="MUERTE_SUBITA" className="input">
          <option value="MUERTE_SUBITA">Muerte súbita (primer punto gana)</option>
          <option value="TIROS_LIBRES">Tiros libres alternados</option>
        </select>
      </Field>
      <button disabled={busy} className="btn-primary w-full">
        {busy ? 'Creando…' : 'Crear pichanga'}
      </button>
    </form>
  );
}
