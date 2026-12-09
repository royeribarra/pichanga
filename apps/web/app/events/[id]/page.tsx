'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LocationLine } from '@/components/EventCard';
import { OrganizerAvatar } from '@/components/OrganizerAvatar';
import { OrganizerContact } from '@/components/OrganizerContact';
import { ParticipantList } from '@/components/ParticipantList';
import { PostEvent } from '@/components/PostEvent';
import { SportIcon } from '@/components/SportIcon';
import { Badge, ErrorMsg, fmtRange, StatusBadge } from '@/components/ui';
import { api, ApiError, uploadProof } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { streamLink } from '@/lib/links';
import { useLiveResource } from '@/lib/hooks';
import { backTarget } from '@/lib/back';
import { STATUS_LABEL, type PichangaEvent } from '@/lib/types';

function useRemaining(expiresAt: string | null | undefined) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!expiresAt) return setLeft(null);
    const tick = () => setLeft(Math.max(0, new Date(expiresAt).getTime() - Date.now()));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [expiresAt]);
  return left;
}

function MyReservation({ ev, reload, isHost }: { ev: PichangaEvent; reload: () => void; isHost: boolean }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const r = ev.myReservation;
  const left = useRemaining(r?.status === 'PENDIENTE_PAGO' ? r.expiresAt : null);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error de conexión');
    } finally {
      setBusy(false);
    }
  }

  if (!user) {
    return (
      <p className="card text-sm">
        <Link href="/login" className="font-semibold text-brand-700 underline">
          Ingresa
        </Link>{' '}
        para unirte a esta pichanga.
      </p>
    );
  }
  const active = r && ['PENDIENTE_PAGO', 'COMPROBANTE_ENVIADO', 'CONFIRMADO', 'LISTA_ESPERA'].includes(r.status);
  // Los organizadores se suman con "Agregar jugador" en su panel (sin pagarse a sí mismos).
  const canJoin = !isHost && ev.status === 'ABIERTO' && (!r || ['CANCELADO', 'CANCELADO_EXPIRADO'].includes(r.status));
  const mm = left !== null ? String(Math.floor(left / 60000)).padStart(2, '0') : '';
  const ss = left !== null ? String(Math.floor((left % 60000) / 1000)).padStart(2, '0') : '';

  return (
    <section className="card space-y-3" aria-labelledby="mi-reserva">
      <h2 id="mi-reserva" className="font-semibold">
        Mi cupo
      </h2>
      <ErrorMsg error={error} />
      {r && <Badge tone={r.status === 'CONFIRMADO' ? 'green' : r.status === 'RECHAZADO' ? 'red' : 'orange'}>{STATUS_LABEL[r.status]}</Badge>}

      {canJoin && (
        <button disabled={busy} onClick={() => run(() => api(`/events/${ev.id}/join`, { method: 'POST' }))} className="btn-primary">
          {ev.taken >= ev.maxCapacity ? 'Anotarme en la lista de espera' : '¡Me apunto!'}
        </button>
      )}

      {r?.status === 'PENDIENTE_PAGO' && (
        <div className="space-y-2 text-sm">
          <p>
            Paga <strong>S/ {ev.fee}</strong> y sube la captura del comprobante antes de que se libere tu cupo:{' '}
            <strong aria-live="polite">{left !== null ? `${mm}:${ss}` : ''}</strong>
          </p>
          <p className="whitespace-pre-line rounded-lg bg-stone-100 p-2">{ev.paymentInfo}</p>
          <label className="label" htmlFor="proof">
            Comprobante (JPG, PNG o WEBP, máx. 5 MB)
          </label>
          <input
            id="proof"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            className="input"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) run(() => uploadProof(r.id, file));
            }}
          />
        </div>
      )}
      {r?.status === 'CONFIRMADO' && <p className="text-sm font-medium">¡Estás adentro! Nos vemos en la cancha.</p>}
      {r?.status === 'COMPROBANTE_ENVIADO' && <p className="text-sm">El host está revisando tu comprobante.</p>}
      {r?.status === 'LISTA_ESPERA' && <p className="text-sm">Si se libera un cupo te avisaremos aquí y tendrás tiempo para pagar.</p>}
      {r?.status === 'RECHAZADO' && <p className="text-sm">El host rechazó tu comprobante. Contáctalo para resolverlo.</p>}
      {r?.status === 'CANCELADO_EXPIRADO' && <p className="text-sm">Tu cupo expiró por falta de comprobante.</p>}

      {active && ev.status === 'ABIERTO' && (
        <button disabled={busy} onClick={() => run(() => api(`/reservations/${r.id}/cancel`, { method: 'POST' }))} className="btn-ghost">
          Cancelar mi cupo
        </button>
      )}
    </section>
  );
}

/** "← Mis partidos", "← Pichangas"…: vuelve a la lista de origen con su pestaña, página y filtros. */
function BackLink() {
  const [back, setBack] = useState<{ href: string; label: string }>({ href: '/', label: 'Pichangas' });
  useEffect(() => setBack(backTarget(window.location.search)), []);
  return (
    <Link href={back.href} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
      <span aria-hidden="true">←</span> {back.label}
    </Link>
  );
}

export default function EventPage() {
  const { id } = useParams<{ id: string }>();
  const { user, loading: authLoading } = useAuth();
  // Espera a conocer al usuario para que la respuesta incluya "mi reserva".
  const { data: ev, error, reload } = useLiveResource<PichangaEvent>(authLoading ? null : `/events/${id}`, id);

  if (error) return <ErrorMsg error={error} />;
  if (!ev) return <p className="text-stone-500">Cargando…</p>;
  const isHost = ev.canManage;

  return (
    <div className="space-y-4">
      <BackLink />
      <div className="card space-y-2">
        <div className="flex items-start justify-between gap-2">
          <h1 className="text-3xl font-bold">{ev.title}</h1>
          <StatusBadge e={ev} />
        </div>
        {ev.status === 'CANCELADO' && (
          <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            <p className="font-semibold">Esta pichanga fue cancelada.</p>
            {ev.cancellationReason && <p>Motivo: {ev.cancellationReason}</p>}
            <p>Si ya pagaste, el organizador coordinará contigo la devolución.</p>
          </div>
        )}
        <p className="flex items-center gap-2 text-sm text-stone-600">
          <OrganizerAvatar id={ev.organizer.id} name={ev.organizer.name} logoVersion={ev.organizer.logoVersion} size={28} />
          <span>
            Organiza:{' '}
            <Link href={`/organizers/${ev.organizer.id}`} className="font-semibold underline">
              {ev.organizer.name}
            </Link>
          </span>
        </p>
        <p className="text-sm text-stone-600">
          <SportIcon sport={ev.sport} label={ev.sportLabel} showLabel chip /> · {fmtRange(ev.startsAt, ev.durationMin)}
        </p>
        {!ev.engineEnabled && !ev.hostManaged && (
          <p className="rounded-lg bg-stone-100 px-3 py-2 text-xs text-stone-600">
            La dinámica de juego de {ev.sportLabel} (equipos, marcador, rotación) aún no está disponible. Puedes usar cupos, pagos y check-in.
          </p>
        )}
        <p className="text-sm">
          Cuota: <strong>S/ {ev.fee}</strong> · Cupos: {ev.taken}/{ev.maxCapacity} (base {ev.baseCapacity})
          {ev.waitlist > 0 && ` · ${ev.waitlist} ${ev.hostManaged ? 'suplente(s)' : 'en lista de espera'}`}
        </p>
        <LocationLine e={ev} />
        <div className="flex flex-wrap gap-2 pt-1">
          {ev.status === 'EN_CURSO' && (
            <a href={streamLink(ev.streamUrl)} target="_blank" rel="noopener noreferrer" className="btn-primary">
              🔴 Ver en vivo
              <span className="sr-only"> (se abre en una pestaña nueva)</span>
            </a>
          )}
          {(ev.status === 'EN_CURSO' || ev.status === 'FINALIZADO') && ev.engineEnabled && (
            <Link href={`/events/${ev.id}/live`} className="btn-primary">
              Ver partido en vivo
            </Link>
          )}
          {isHost && (
            <Link href={`/events/${ev.id}/host`} className="btn-ghost">
              Panel del host
            </Link>
          )}
        </div>
      </div>

      {(!isHost || ev.myReservation) && <MyReservation ev={ev} reload={reload} isHost={isHost} />}
      {/* Orden: participantes, contacto del organizador y, en listas armadas por él, cómo anotarse. */}
      <ParticipantList eventId={ev.id} finished={ev.status !== 'ABIERTO'} />
      <OrganizerContact organizerName={ev.organizer.name} phone={ev.organizer.contactPhone} hasContact={ev.organizer.hasContact} loggedIn={!!user} />
      {ev.hostManaged && ev.status === 'ABIERTO' && !isHost && (
        <p className="card text-sm">
          Puedes apuntarte arriba y pagar por la plataforma: el organizador confirma tu pago y apareces en la lista con 🪙. También puedes
          escribirle para que te anote él.
        </p>
      )}
      {ev.status === 'FINALIZADO' && <PostEvent eventId={ev.id} />}
    </div>
  );
}
