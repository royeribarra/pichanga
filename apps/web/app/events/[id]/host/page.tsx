'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { HostParticipants } from '@/components/HostParticipants';
import { PhoneLinks } from '@/components/PhoneLinks';
import { Badge, ErrorMsg } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLiveResource } from '@/lib/hooks';
import { ProofViewer } from '@/components/ProofViewer';
import { notifyPendingChanged } from '@/lib/pending';
import { STATUS_LABEL, positionOf, type LiveState, type PichangaEvent, type Reservation, type Sport, type SportProfile } from '@/lib/types';

/** " · PG" si hay posición; vacío si el jugador no la definió. */
const posLabel = (p: string | null) => (p ? ` · ${p}` : '');

interface Found {
  id: string;
  alias: string;
  sports: SportProfile[];
  level: number;
}

/** El organizador suma a alguien directamente (p. ej. acordado por interno), con o sin cuota. */
function AddPlayer({ eventId, sport, disabled, onAdded }: { eventId: string; sport: Sport; disabled: boolean; onAdded: () => void }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Found[]>([]);
  const [waived, setWaived] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (q.trim().length < 2) return setResults([]);
    const t = setTimeout(() => {
      api<Found[]>(`/players/search?q=${encodeURIComponent(q.trim())}`).then(setResults).catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  async function add(p: Found) {
    setMsg(null);
    try {
      await api(`/events/${eventId}/players`, { method: 'POST', body: { userId: p.id, feeWaived: waived } });
      setMsg({ ok: true, text: `${p.alias} agregado${waived ? ' sin cuota' : ''}.` });
      setQ('');
      onAdded();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'Error de conexión' });
    }
  }

  return (
    <section className="card space-y-3" aria-labelledby="agregar">
      <h2 id="agregar" className="font-semibold">
        Agregar jugador
      </h2>
      <p className="text-sm text-stone-600">Queda confirmado de inmediato, sin pasar por el comprobante. Puede ser el propio host.</p>
      <div>
        <label htmlFor="buscar" className="label">
          Buscar por alias
        </label>
        <input id="buscar" className="input" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" disabled={disabled} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="h-4 w-4" checked={waived} onChange={(e) => setWaived(e.target.checked)} />
        Sin cuota (acuerdo previo)
      </label>
      {msg && (
        <p role={msg.ok ? 'status' : 'alert'} className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>
          {msg.text}
        </p>
      )}
      {results.length > 0 && (
        <ul className="divide-y divide-stone-100">
          {results.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span>
                {p.alias} <span className="text-stone-500">{posLabel(positionOf(p.sports, sport))}{sport === 'BASQUETBOL' ? ` · ${p.level}` : ''}</span>
              </span>
              <button className="btn-ghost" disabled={disabled} onClick={() => add(p)}>
                Agregar
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function HostPage() {
  const { id } = useParams<{ id: string }>();
  const { user, loading } = useAuth();
  const ev = useLiveResource<PichangaEvent>(`/events/${id}`, id);
  const res = useLiveResource<Reservation[]>(user ? `/events/${id}/reservations` : null, id);
  const live = useLiveResource<LiveState>(`/events/${id}/live`, id);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<'cancel' | 'finish' | 'reopen' | null>(null);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      ev.reload();
      res.reload();
      live.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error de conexión');
    } finally {
      setBusy(false);
    }
  }

  if (loading || ev.loading) return <p className="text-stone-500">Cargando…</p>;
  if (!ev.data) return <ErrorMsg error={ev.error ?? 'Evento no encontrado'} />;
  if (!user || !ev.data.canManage) return <ErrorMsg error="Solo los hosts del organizador pueden ver este panel." />;

  const sport = ev.data.sport;
  const list = res.data ?? [];
  const pending = list.filter((r) => r.status === 'COMPROBANTE_ENVIADO');
  const confirmed = list.filter((r) => r.status === 'CONFIRMADO');
  const managed = ev.data.hostManaged;
  const waiting = list.filter((r) => (managed ? ['PENDIENTE_PAGO'] : ['PENDIENTE_PAGO', 'LISTA_ESPERA']).includes(r.status));
  const present = confirmed.filter((r) => r.courtStatus === 'CHECKED_IN').length;
  const status = ev.data.status;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold">Panel del host · {ev.data.title}</h1>
        <Link href={`/events/${id}`} className="btn-ghost">
          Ver evento
        </Link>
      </div>
      <ErrorMsg error={error} />

      {/* Comprobantes por validar: en todas las pichangas (también en listas del organizador, donde los jugadores con
          cuenta pueden apuntarse y pagar). */}
      <section className="card space-y-2" aria-labelledby="validar">
        <h2 id="validar" className="font-semibold">
          Comprobantes por validar ({pending.length})
        </h2>
        {pending.length === 0 && <p className="text-sm text-stone-500">No hay comprobantes pendientes.</p>}
        {pending.map((r) => (
          <div key={r.id} className="rounded-lg border border-stone-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">
                {r.user?.alias} <span className="text-sm text-stone-500">({r.user?.fullName}){posLabel(positionOf(r.user?.sports, sport))}{sport === 'BASQUETBOL' ? ` · nivel ${r.user?.level}` : ''}</span>
              </span>
              <div className="flex gap-2">
                <button disabled={busy} className="btn-primary" onClick={() => act(() => api(`/reservations/${r.id}/confirm`, { method: 'POST' }).then(notifyPendingChanged))}>
                  Confirmar
                </button>
                <button disabled={busy} className="btn-danger" onClick={() => act(() => api(`/reservations/${r.id}/reject`, { method: 'POST' }).then(notifyPendingChanged))}>
                  Rechazar
                </button>
              </div>
            </div>
            {r.user?.phone && (
              <p className="mt-1">
                <PhoneLinks phone={r.user.phone} compact />
              </p>
            )}
            <div className="mt-2">
              <ProofViewer reservationId={r.id} />
            </div>
          </div>
        ))}
        {waiting.length > 0 && (
          <p className="text-sm text-stone-500">
            {ev.data.hostManaged ? 'Sin comprobante todavía' : 'Sin comprobante / en espera'}: {waiting.map((r) => `${r.user?.alias} (${STATUS_LABEL[r.status]})`).join(', ')}
          </p>
        )}
      </section>
      {ev.data.hostManaged ? (
        <HostParticipants event={ev.data} reservations={list} onChanged={() => { ev.reload(); res.reload(); }} />
      ) : (
        <>

      {status === 'ABIERTO' && <AddPlayer eventId={id} sport={ev.data.sport} disabled={busy} onAdded={() => { ev.reload(); res.reload(); }} />}

      <section className="card space-y-2" aria-labelledby="checkin">
        <h2 id="checkin" className="font-semibold">
          Check-in ({present}/{confirmed.length} presentes)
        </h2>
        {confirmed.length === 0 && <p className="text-sm text-stone-500">Aún no hay jugadores confirmados.</p>}
        <ul className="divide-y divide-stone-100">
          {confirmed.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>
                {r.user?.alias} <span className="text-stone-500">({r.user?.fullName}){posLabel(positionOf(r.user?.sports, sport))}{sport === 'BASQUETBOL' ? ` · ${r.user?.level}` : ''}</span>
                {r.user?.phone && (
                  <span className="mt-0.5 block">
                    <PhoneLinks phone={r.user.phone} compact />
                  </span>
                )}
                {r.feeWaived && <> <Badge tone="blue">Sin cuota</Badge></>}
                {r.addedByHost && !r.feeWaived && <> <Badge tone="stone">Agregado por host</Badge></>}
              </span>
              <span role="group" aria-label={`Asistencia de ${r.user?.alias}`} className="flex gap-1">
                <button
                  disabled={busy || status === 'FINALIZADO' || status === 'CANCELADO'}
                  aria-pressed={r.courtStatus === 'CHECKED_IN'}
                  className={r.courtStatus === 'CHECKED_IN' ? 'btn-primary' : 'btn-ghost'}
                  onClick={() => act(() => api(`/reservations/${r.id}/checkin`, { method: 'PATCH', body: { courtStatus: 'CHECKED_IN' } }))}
                >
                  Presente
                </button>
                <button
                  disabled={busy || status === 'FINALIZADO' || status === 'CANCELADO'}
                  aria-pressed={r.courtStatus === 'NO_SHOW'}
                  className={r.courtStatus === 'NO_SHOW' ? 'btn-danger' : 'btn-ghost'}
                  onClick={() => act(() => api(`/reservations/${r.id}/checkin`, { method: 'PATCH', body: { courtStatus: 'NO_SHOW' } }))}
                >
                  No show
                </button>
              </span>
            </li>
          ))}
        </ul>
      </section>
        </>
      )}

      {ev.data.engineEnabled && (
      <section className="card space-y-3" aria-labelledby="equipos">
        <h2 id="equipos" className="font-semibold">
          Equipos
        </h2>
        {status !== 'FINALIZADO' && status !== 'CANCELADO' && (live.data?.history.length ?? 0) === 0 && (
          <button
            disabled={busy || present < 4}
            className="btn-primary"
            onClick={() =>
              act(async () => {
                const r = await api<LiveState>(`/events/${id}/teams/generate`, { method: 'POST' });
                setNotice(r.balance?.warnings ?? []);
              })
            }
          >
            {live.data?.teams.length ? 'Regenerar equipos' : 'Generar equipos con los presentes'}
          </button>
        )}
        {notice.map((w) => (
          <p key={w} role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {w}
          </p>
        ))}
        <div className="grid gap-3 sm:grid-cols-3">
          {live.data?.teams.map((t) => {
            const avg = t.members.reduce((s, m) => s + m.level, 0) / (t.members.length || 1);
            return (
              <div key={t.id} className="rounded-lg border border-stone-200 p-3">
                <h3 className="font-semibold">
                  {t.name} <span className="text-xs font-normal text-stone-500">nivel medio {avg.toFixed(2)}</span>
                </h3>
                <ol className="mt-1 text-sm">
                  {t.members.map((m, i) => (
                    <li key={m.userId} className={i >= 5 ? 'text-stone-500' : ''}>
                      {m.alias}{posLabel(m.position)} · {m.level}
                      {i >= 5 && ' (banca)'}
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
        </div>
        {live.data?.current && (
          <Link href={`/events/${id}/live`} className="btn-primary">
            Ir a la mesa de control
          </Link>
        )}
      </section>
      )}

      <form
        className="card space-y-2"
        aria-labelledby="lugar"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          act(() => api(`/events/${id}/location`, { method: 'PATCH', body: { locationName: f.get('locationName'), locationUrl: f.get('locationUrl') } }));
        }}
      >
        <h2 id="lugar" className="font-semibold">
          Lugar
        </h2>
        <p className="text-sm text-stone-600">El nombre se muestra en el listado para que la gente vea dónde será sin entrar al evento.</p>
        <label htmlFor="locationName" className="label">Nombre del lugar</label>
        <input id="locationName" name="locationName" required minLength={3} maxLength={120} defaultValue={ev.data.locationName ?? ''} className="input" placeholder="Parque Kennedy, Miraflores" />
        <label htmlFor="locationUrl" className="label">Enlace de Google Maps</label>
        <input id="locationUrl" name="locationUrl" type="url" required defaultValue={ev.data.locationUrl} className="input" />
        <button disabled={busy} className="btn-ghost">Guardar lugar</button>
      </form>

      <form
        className="card space-y-2"
        aria-labelledby="stream"
        onSubmit={(e) => {
          e.preventDefault();
          const v = String(new FormData(e.currentTarget).get('streamUrl') ?? '');
          act(() => api(`/events/${id}/stream`, { method: 'PATCH', body: { streamUrl: v || null } }));
        }}
      >
        <h2 id="stream" className="font-semibold">
          Transmisión en vivo
        </h2>
        <p className="text-sm text-stone-600">Los asistentes verán el botón "Ver en vivo" cuando el evento esté en curso. Si lo dejas vacío se usa el TikTok de la plataforma.</p>
        <label htmlFor="streamUrl" className="label">Enlace (https)</label>
        <input id="streamUrl" name="streamUrl" type="url" pattern="https://.*" defaultValue={ev.data.streamUrl ?? ''} className="input" placeholder="https://www.tiktok.com/@tu_usuario/live" />
        <button disabled={busy} className="btn-ghost">Guardar enlace</button>
      </form>

      <section className="card flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm">
          Estado del evento: <Badge tone={status === 'CANCELADO' ? 'red' : 'orange'}>{status}</Badge>
        </span>
        {status === 'CANCELADO' && (
          <button disabled={busy} className="btn-primary" onClick={() => setDialog('reopen')}>
            Reabrir pichanga
          </button>
        )}
        {status !== 'FINALIZADO' && status !== 'CANCELADO' && (
          <div className="flex flex-wrap gap-2">
            <button
              disabled={busy}
              className="btn-danger"
              onClick={() => setDialog('finish')}
            >
              Finalizar evento
            </button>
            <button
              disabled={busy}
              className="btn-danger"
              onClick={() => setDialog('cancel')}
            >
              Cancelar pichanga
            </button>
          </div>
        )}
      </section>

      {dialog === 'finish' && (
        <ConfirmDialog
          title="¿Finalizar el evento?"
          confirmLabel="Sí, finalizar"
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={async () => {
            await act(() => api(`/events/${id}/status/FINALIZADO`, { method: 'PATCH' }));
            setDialog(null);
          }}
        >
          <ul className="list-disc space-y-1 pl-5">
            <li>Ya no se podrán registrar partidos ni hacer check-in.</li>
            <li>Se abre la votación de MVP y la calibración de nivel para los participantes.</li>
            <li>No se puede reabrir.</li>
          </ul>
        </ConfirmDialog>
      )}

      {dialog === 'reopen' && (
        <ConfirmDialog
          title="¿Reabrir esta pichanga?"
          confirmLabel="Sí, reabrir pichanga"
          tone="primary"
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={async () => {
            await act(() => api(`/events/${id}/reopen`, { method: 'POST' }));
            setDialog(null);
          }}
        >
          <p>Esto es lo que va a pasar:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              La pichanga vuelve a estar <strong>{ev.data.statusBeforeCancel === 'EN_CURSO' ? 'en curso' : 'abierta'}</strong> y desaparece el aviso de
              cancelación para todos.
            </li>
            <li>
              {ev.data.statusBeforeCancel === 'EN_CURSO'
                ? 'El partido que estaba en juego se recupera con su marcador y su tiempo, en pausa.'
                : 'Los jugadores podrán volver a inscribirse y la lista de espera se actualiza si hay cupos libres.'}
            </li>
            <li>Las reservas y check-ins se mantienen como estaban. Los pagos pendientes que vencieron mientras estuvo cancelada no se restauran.</li>
            <li>
              <strong>Si ya devolviste pagos</strong>, coordina con esos jugadores: la app no sabe qué devoluciones hiciste.
            </li>
          </ul>
        </ConfirmDialog>
      )}

      {dialog === 'cancel' && (
        <ConfirmDialog
          title="¿Cancelar esta pichanga?"
          confirmLabel="Sí, cancelar pichanga"
          reasonLabel="Motivo para los jugadores (opcional)"
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={async (reason) => {
            await act(() => api(`/events/${id}/cancel`, { method: 'POST', body: { reason } }));
            setDialog(null);
          }}
        >
          <p>Esto es lo que va a pasar:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>El evento se cierra para todos y se muestra como <strong>cancelado</strong> con tu motivo.</li>
            <li>Nadie podrá inscribirse, hacer check-in ni jugar; se anulan los partidos pendientes o en curso.</li>
            <li>
              <strong>La app no devuelve pagos.</strong> Tienes {confirmed.filter((r) => !r.feeWaived).length} jugador(es) confirmado(s) con cuota
              {' '}(S/ {ev.data.fee} c/u): la devolución la coordinas tú con ellos.
            </li>
            <li>Podrás <strong>reabrirla</strong> después; los partidos en juego se recuperan con su marcador y tiempo.</li>
          </ul>
        </ConfirmDialog>
      )}
    </div>
  );
}
