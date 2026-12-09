'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { CoinIcon } from '@/components/CoinIcon';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ErrorMsg, fmtDate } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import type { PichangaEvent, Reservation } from '@/lib/types';

interface Props {
  event: PichangaEvent;
  reservations: Reservation[];
  onChanged: () => void;
}

/**
 * Lista de participantes que arma el organizador: pega nombres, marca con 🪙 a quien ya pagó (cobra por fuera)
 * y todo se ve en la página pública del evento. Los participantes sin cuenta los anota el organizador; los que tienen
 * cuenta también pueden apuntarse y pagar (su comprobante se valida en el panel del host).
 */
export function HostParticipants({ event, reservations, onChanged }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [names, setNames] = useState('');
  const [paid, setPaid] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [removing, setRemoving] = useState<Reservation | null>(null);
  const [others, setOthers] = useState<PichangaEvent[]>([]);
  const [from, setFrom] = useState('');

  const open = event.status === 'ABIERTO';
  const confirmed = reservations.filter((r) => r.status === 'CONFIRMADO');
  const subs = reservations.filter((r) => r.status === 'LISTA_ESPERA');
  const paidCount = confirmed.filter((r) => r.paid).length;

  // Otros horarios del mismo organizador, para copiar su lista (típicamente el de ayer).
  useEffect(() => {
    api<PichangaEvent[]>(`/events?organizerId=${event.organizer.id}&when=all`)
      .then((all) => setOthers(all.filter((e) => e.id !== event.id && e.hostManaged).sort((a, b) => b.startsAt.localeCompare(a.startsAt))))
      .catch(() => setOthers([]));
  }, [event.id, event.organizer.id]);

  async function run(fn: () => Promise<unknown>, ok?: (r: any) => string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const r = await fn();
      if (ok) setNotice(ok(r));
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error de conexión');
    } finally {
      setBusy(false);
    }
  }

  function onAdd(e: FormEvent) {
    e.preventDefault();
    const list = names.split('\n').map((n) => n.trim()).filter(Boolean);
    if (list.length === 0) return;
    void run(
      async () => {
        const r = await api<{ added: number; skipped: string[] }>(`/events/${event.id}/guests`, { method: 'POST', body: { names: list, paid } });
        setNames('');
        return r;
      },
      (r) => `${r.added} agregado(s).${r.skipped.length ? ` Ya estaban o estaban repetidos: ${r.skipped.join(', ')}.` : ''}`,
    );
  }

  const row = (r: Reservation, n: number) => (
    <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="w-6 shrink-0 text-right tabular-nums text-stone-500">{n}.</span>
        {editing?.id === r.id ? (
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => api(`/reservations/${r.id}/participant`, { method: 'PATCH', body: { guestName: editing.name } })).then(() => setEditing(null));
            }}
          >
            <label className="sr-only" htmlFor={`n-${r.id}`}>
              Nombre
            </label>
            <input id={`n-${r.id}`} className="input !py-1" value={editing.name} maxLength={60} onChange={(e) => setEditing({ id: r.id, name: e.target.value })} />
            <button className="btn-primary !px-3 !py-1" disabled={busy}>
              Guardar
            </button>
            <button type="button" className="btn-ghost !px-3 !py-1" onClick={() => setEditing(null)}>
              Cancelar
            </button>
          </form>
        ) : (
          <span className="min-w-0 break-words font-medium">
            {r.displayName}
            {!r.isGuest && <span className="ml-1 text-xs font-normal text-stone-500">(con cuenta)</span>}
          </span>
        )}
      </span>
      {editing?.id !== r.id && (
        <span className="flex items-center gap-1">
          {r.status === 'CONFIRMADO' && (
            <button
              disabled={busy || !open}
              aria-pressed={!!r.paid}
              aria-label={`${r.paid ? 'Quitar pago de' : 'Marcar pago de'} ${r.displayName}`}
              title={r.paid ? 'Pagó (clic para quitar)' : 'Marcar como pagado'}
              className={r.paid ? 'btn-primary !px-3 !py-1' : 'btn-ghost !px-3 !py-1'}
              onClick={() => run(() => api(`/reservations/${r.id}/participant`, { method: 'PATCH', body: { paid: !r.paid } }))}
            >
              <CoinIcon />
            </button>
          )}
          {r.isGuest && (
            <button disabled={busy || !open} className="btn-ghost !px-3 !py-1" onClick={() => setEditing({ id: r.id, name: r.displayName ?? '' })}>
              Editar
            </button>
          )}
          <button disabled={busy || !open} className="btn-ghost !px-3 !py-1" onClick={() => setRemoving(r)}>
            Quitar
          </button>
        </span>
      )}
    </li>
  );

  return (
    <section className="card space-y-4" aria-labelledby="participantes">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="participantes" className="font-semibold">
          Lista de participantes{' '}
          <span className="font-sans text-sm font-normal text-stone-600">
            {confirmed.length}/{event.maxCapacity} · <CoinIcon size={16} /> {paidCount}
          </span>
        </h2>
        <a href={`/events/${event.id}`} className="text-sm font-semibold text-brand-700 underline">
          Ver como la ven los jugadores
        </a>
      </div>
      <p className="text-sm text-stone-600">
        Escribe los nombres de quienes no tienen cuenta. Los jugadores con cuenta también pueden apuntarse solos y pagar: sus comprobantes aparecen arriba para
        que los confirmes, y al confirmarlos entran a la lista con 🪙. Lo que pongas aquí lo ven todos en la página del evento.
        Dile a la gente que revise la app.
      </p>

      <ErrorMsg error={error} />
      {notice && (
        <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          {notice}
        </p>
      )}

      {open ? (
        <form onSubmit={onAdd} className="space-y-2">
          <label htmlFor="nombres" className="label">
            Agregar jugadores (un nombre por línea; puedes pegar varios)
          </label>
          <textarea
            id="nombres"
            rows={4}
            className="input"
            value={names}
            onChange={(e) => setNames(e.target.value)}
            placeholder={'Juan\nLuis R.\nCarlos'}
          />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
            Ya pagaron (marcar con <CoinIcon size={16} />)
          </label>
          <button className="btn-primary" disabled={busy || !names.trim()}>
            Agregar a la lista
          </button>
          <p className="text-xs text-stone-600">Usa solo el nombre o apodo: la lista es pública. Pasado el cupo, los demás quedan como suplentes y suben solos si alguien se baja.</p>
        </form>
      ) : (
        <p className="rounded-lg bg-stone-100 px-3 py-2 text-sm text-stone-700">El evento no está abierto: la lista ya no se puede editar.</p>
      )}

      {open && others.length > 0 && (
        <div className="space-y-2 rounded-xl border border-stone-200 p-3">
          <label htmlFor="copiar" className="label">
            Partir de la lista de otro horario
          </label>
          <div className="flex flex-wrap gap-2">
            <select id="copiar" className="input !w-auto min-w-0 flex-1" value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">Elige un horario…</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  {fmtDate(o.startsAt)} · {o.taken} anotado(s)
                </option>
              ))}
            </select>
            <button
              className="btn-ghost"
              disabled={busy || !from}
              onClick={() =>
                run(
                  () => api(`/events/${event.id}/copy-participants`, { method: 'POST', body: { fromEventId: from } }),
                  (r) => `${r.added} copiado(s); los pagos no se copian.`,
                )
              }
            >
              Copiar lista
            </button>
          </div>
        </div>
      )}

      <div>
        {confirmed.length === 0 ? (
          <p className="text-sm text-stone-500">Aún no hay nadie en la lista.</p>
        ) : (
          <ol className="divide-y divide-stone-100">{confirmed.map((r, i) => row(r, i + 1))}</ol>
        )}
        {subs.length > 0 && (
          <>
            <h3 className="mt-4 text-sm font-semibold text-stone-700">Suplentes ({subs.length})</h3>
            <ol className="divide-y divide-stone-100">{subs.map((r, i) => row(r, i + 1))}</ol>
          </>
        )}
      </div>

      {removing && (
        <ConfirmDialog
          title={`¿Quitar a ${removing.displayName}?`}
          confirmLabel="Sí, quitar"
          busy={busy}
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            await run(() => api(`/reservations/${removing.id}`, { method: 'DELETE' }));
            setRemoving(null);
          }}
        >
          <ul className="list-disc space-y-1 pl-5">
            <li>Sale de la lista pública.</li>
            {removing.paid && (
              <li>
                <strong>Tenía la marca de pago <CoinIcon size={16} />:</strong> si ya te pagó, la devolución la coordinas tú con esa persona.
              </li>
            )}
            {subs.length > 0 && removing.status === 'CONFIRMADO' && <li>El primer suplente ({subs[0]?.displayName}) pasa a confirmado.</li>}
          </ul>
        </ConfirmDialog>
      )}
    </section>
  );
}
