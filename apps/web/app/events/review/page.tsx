'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { PhoneLinks } from '@/components/PhoneLinks';
import { ProofViewer } from '@/components/ProofViewer';
import { SportIcon } from '@/components/SportIcon';
import { Badge, ErrorMsg, fmtRange } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { eventHref } from '@/lib/back';
import { notifyPendingChanged } from '@/lib/pending';
import { SPORT_OPTIONS, type Reservation, type Sport } from '@/lib/types';
type Pending = Reservation & {
  event: { id: string; title: string; sport: Sport; startsAt: string; durationMin: number; status: string; fee: number; organizerName: string };
};
/** Todos los comprobantes por revisar de mis organizadores, agrupados por pichanga, para validarlos rápido. */
export default function ReviewPage() {
  const { user, organizers, loading } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<Pending[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);
  const load = useCallback(
    () =>
      api<Pending[]>('/reservations/pending')
        .then((r) => {
          setItems(r);
          setError(null);
        })
        .catch((e) => setError(e instanceof ApiError ? e.message : 'Error de conexión')),
    [],
  );
  useEffect(() => {
    if (user) void load();
  }, [user, load]);
  async function decide(r: Pending, action: 'confirm' | 'reject') {
    setBusy(r.id);
    setError(null);
    setNotice(null);
    try {
      await api(`/reservations/${r.id}/${action}`, { method: 'POST' });
      setItems((cur) => cur?.filter((x) => x.id !== r.id) ?? null);
      setNotice(action === 'confirm' ? `Confirmado: ${r.displayName} en «${r.event.title}».` : `Rechazado: ${r.displayName} en «${r.event.title}».`);
      notifyPendingChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error de conexión');
      void load();
    } finally {
      setBusy(null);
    }
  }
  if (!user || organizers === null) return <p className="text-stone-500">Cargando…</p>;
  if (organizers.length === 0) return <p className="card">Esta sección es para organizadores.</p>;
  // Agrupa por pichanga conservando el orden (la más próxima primero).
  const groups: { event: Pending['event']; rows: Pending[] }[] = [];
  for (const r of items ?? []) {
    const g = groups.find((x) => x.event.id === r.event.id);
    if (g) g.rows.push(r);
    else groups.push({ event: r.event, rows: [r] });
  }
  const multiOrg = organizers.length > 1;
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold">
        Comprobantes por revisar {items && <span className="text-base font-semibold normal-case tracking-normal text-stone-600">({items.length})</span>}
      </h1>
      <p className="text-sm text-stone-600">
        Revisa que el pago llegó a tu Yape, Plin o cuenta y confirma. Al confirmar, el jugador queda con su cupo (y con 🪙 en las listas). Si lo rechazas, libera el
        cupo y le avisamos.
      </p>
      <ErrorMsg error={error} />
      {notice && (
        <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          {notice}
        </p>
      )}
      {!items && !error && <p className="text-stone-500">Cargando…</p>}
      {items?.length === 0 && (
        <div className="card space-y-2">
          <p>No tienes comprobantes por revisar. 🎉</p>
          <Link href="/events/mine" className="btn-ghost">
            Ir a Mis pichangas
          </Link>
        </div>
      )}
      {groups.map(({ event, rows }) => (
        <section key={event.id} className="card space-y-3" aria-labelledby={`ev-${event.id}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 id={`ev-${event.id}`} className="font-semibold">
                <Link href={eventHref(event.id, '/events/review')} className="hover:underline">
                  {event.title}
                </Link>
                {new Date(event.startsAt).getTime() + event.durationMin * 60_000 < Date.now() && (
                  <span className="ml-2 align-middle">
                    <Badge tone="stone">Ya pasó</Badge>
                  </span>
                )}
              </h2>
              <p className="text-sm text-stone-600">
                <SportIcon sport={event.sport} label={SPORT_OPTIONS.find((o) => o.value === event.sport)?.label ?? event.sport} showLabel chip /> ·{' '}
                {fmtRange(event.startsAt, event.durationMin)} · S/ {event.fee}
                {multiOrg && ` · ${event.organizerName}`}
              </p>
            </div>
            <Link href={`/events/${event.id}/host`} className="text-sm font-semibold text-brand-700 underline">
              Panel de esta pichanga
            </Link>
          </div>
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.id} className="rounded-xl border border-stone-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {r.displayName} {r.user?.fullName && <span className="text-sm font-normal text-stone-500">({r.user.fullName})</span>}
                  </span>
                  <span className="flex gap-2">
                    <button disabled={busy !== null} className="btn-primary" onClick={() => void decide(r, 'confirm')}>
                      {busy === r.id ? '…' : 'Confirmar'}
                    </button>
                    <button disabled={busy !== null} className="btn-danger" onClick={() => void decide(r, 'reject')}>
                      Rechazar
                    </button>
                  </span>
                </div>
                {r.user?.phone && (
                  <p className="mt-1">
                    <PhoneLinks phone={r.user.phone} compact />
                  </p>
                )}
                <ProofViewer reservationId={r.id} autoLoad />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
