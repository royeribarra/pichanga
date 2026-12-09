'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ErrorMsg } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { streamLink } from '@/lib/links';
import { formatClock, useCountdown, useLiveResource } from '@/lib/hooks';
import type { LiveState, MatchView, PichangaEvent } from '@/lib/types';

function Scoreboard({ m, remaining }: { m: MatchView; remaining: number }) {
  const over = remaining === 0;
  return (
    <div className="card text-center">
      <p className="text-sm text-stone-500">Partido #{m.sequence}</p>
      <p
        className={`scoreboard-digit text-8xl sm:text-9xl ${over ? 'text-red-400' : ''}`}
        role="timer"
        aria-label={`Tiempo restante ${formatClock(remaining)}`}
      >
        {formatClock(remaining)}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {[
          { t: m.teamA, s: m.scoreA },
          { t: m.teamB, s: m.scoreB },
        ].map(({ t, s }) => (
          <div key={t.id} className="rounded-2xl bg-stone-100 p-3">
            <p className="font-display text-xl font-bold uppercase tracking-wide">{t.name}</p>
            <p className="scoreboard-digit text-7xl sm:text-8xl" aria-live="polite">
              {s}
            </p>
            <ul className="mt-1 text-xs text-stone-600">
              {m.players
                .filter((p) => p.teamId === t.id)
                .map((p) => (
                  <li key={p.userId}>
                    {p.alias}{p.position ? ` · ${p.position}` : ''}
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
      {over && m.tied && m.status !== 'FINALIZADO' && (
        <p role="status" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Empate al acabar el tiempo: desempate. El primer punto gana (muerte súbita) o tiros libres alternados.
        </p>
      )}
    </div>
  );
}

function Controls({ m, remaining, restorable, onChanged }: { m: MatchView; remaining: number; restorable: MatchView | null; onChanged: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [askAnnul, setAskAnnul] = useState(false);
  const [confirmMsg, setConfirmMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error de conexión');
    } finally {
      setBusy(false);
    }
  }

  const clock = (a: 'start' | 'pause' | 'reset') => run(() => api(`/matches/${m.id}/clock/${a}`, { method: 'POST' }));
  const score = (team: 'A' | 'B', delta: number) => run(() => api(`/matches/${m.id}/score`, { method: 'POST', body: { team, delta } }));
  const preview = () =>
    run(async () => {
      const r = await api<{ message: string }>(`/matches/${m.id}/finish-preview`);
      setConfirmMsg(r.message);
    });

  return (
    <div className="space-y-3">
      <ErrorMsg error={error} />
      <div className="grid grid-cols-3 gap-2">
        <button disabled={busy || m.running} onClick={() => clock('start')} className="btn-primary py-4 text-base">
          {m.status === 'PAUSADO' ? 'Reanudar' : 'Iniciar'}
        </button>
        <button disabled={busy || !m.running} onClick={() => clock('pause')} className="btn-ghost py-4 text-base">
          Pausar
        </button>
        <button disabled={busy} onClick={() => clock('reset')} className="btn-ghost py-4 text-base">
          Resetear
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {(['A', 'B'] as const).map((side) => {
          const team = side === 'A' ? m.teamA : m.teamB;
          return (
            <div key={side} role="group" aria-label={`Marcador ${team.name}`} className="grid grid-cols-3 gap-2">
              <p className="col-span-3 text-center text-sm font-semibold">{team.name}</p>
              {[1, 2, 3].map((d) => (
                <button key={d} disabled={busy} onClick={() => score(side, d)} className="btn-primary py-5 font-display text-3xl">
                  +{d}
                </button>
              ))}
              <button disabled={busy} onClick={() => score(side, -1)} className="btn-ghost col-span-3 py-3" aria-label={`Quitar 1 punto a ${team.name}`}>
                −1 (corregir)
              </button>
            </div>
          );
        })}
      </div>
      {(remaining === 0 || m.targetReached) && !confirmMsg && (
        <p role="status" className="text-center text-sm font-medium text-brand-700">
          {m.targetReached ? 'Se alcanzó el límite de puntos.' : 'Se acabó el tiempo.'} Puedes finalizar el partido.
        </p>
      )}
      <button disabled={busy} onClick={preview} className="btn-danger w-full py-4 text-base">
        FINALIZAR PARTIDO
      </button>
      <button disabled={busy} className="btn-ghost w-full" onClick={() => setAskAnnul(true)}>
        Anular partido
      </button>

      {restorable && (
        <div className="card space-y-2 border-amber-300 bg-amber-50">
          <p className="text-sm">
            Partido #{restorable.sequence} anulado ({restorable.teamA.name} {restorable.scoreA} - {restorable.scoreB} {restorable.teamB.name}).
          </p>
          <button
            disabled={busy}
            className="btn-primary w-full"
            onClick={() => run(() => api(`/matches/${restorable.id}/resume`, { method: 'POST' }))}
          >
            Reanudar partido anulado
          </button>
          <p className="text-xs text-stone-600">Disponible mientras el partido nuevo no se haya empezado a jugar.</p>
        </div>
      )}

      {askAnnul && (
        <ConfirmDialog
          title="¿Anular este partido?"
          confirmLabel="Sí, anular partido"
          busy={busy}
          onCancel={() => setAskAnnul(false)}
          onConfirm={() =>
            run(async () => {
              await api(`/matches/${m.id}/cancel`, { method: 'POST' });
              setAskAnnul(false);
            })
          }
        >
          <p>
            Marcador actual: <strong>{m.teamA.name} {m.scoreA} - {m.scoreB} {m.teamB.name}</strong> · tiempo restante {formatClock(remaining)}.
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>El partido <strong>no contará</strong> en estadísticas, victorias seguidas ni rotación.</li>
            <li>Se descartan su marcador y su tiempo.</li>
            <li>Se crea un partido nuevo 0 - 0 con los mismos equipos.</li>
            <li>Podrás reanudarlo mientras el partido nuevo no se haya empezado a jugar.</li>
          </ul>
        </ConfirmDialog>
      )}

      {confirmMsg && (
        <div role="alertdialog" aria-modal="true" aria-labelledby="fin-title" className="card space-y-3 border-brand-500">
          <h2 id="fin-title" className="font-semibold">
            Confirmar resultado
          </h2>
          <p className="text-sm">{confirmMsg}</p>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-ghost" onClick={() => setConfirmMsg(null)}>
              Volver
            </button>
            <button
              className="btn-primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api(`/matches/${m.id}/finish`, { method: 'POST' });
                  setConfirmMsg(null);
                })
              }
            >
              Confirmar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Match({ m, isHost, restorable, reload }: { m: MatchView; isHost: boolean; restorable: MatchView | null; reload: () => void }) {
  const remaining = useCountdown(m.remainingMs, m.running, m.serverNow);
  const buzzed = useRef<string | null>(null);

  // Alerta visual/vibración a los 00:00 (una vez por partido).
  useEffect(() => {
    if (m.running && remaining === 0 && buzzed.current !== m.id) {
      buzzed.current = m.id;
      navigator.vibrate?.([300, 100, 300, 100, 600]);
    }
  }, [remaining, m.running, m.id]);

  return (
    <div className={`space-y-4 ${remaining === 0 && m.status !== 'FINALIZADO' ? 'rounded-xl ring-4 ring-red-500' : ''}`}>
      <Scoreboard m={m} remaining={remaining} />
      {isHost && <Controls m={m} remaining={remaining} restorable={restorable} onChanged={reload} />}
    </div>
  );
}

export default function LivePage() {
  const { id } = useParams<{ id: string }>();
  const { loading: authLoading } = useAuth();
  // Se espera al usuario para que el evento traiga canManage.
  const ev = useLiveResource<PichangaEvent>(authLoading ? null : `/events/${id}`, null);
  const live = useLiveResource<LiveState>(`/events/${id}/live`, id);
  const isHost = !!ev.data?.canManage;

  if (live.error) return <ErrorMsg error={live.error} />;
  if (!live.data) return <p className="text-stone-500">Cargando…</p>;
  const { current, teams, history, restorable } = live.data;
  const cancelled = ev.data?.status === 'CANCELADO';
  const streaming = ev.data?.status === 'EN_CURSO';
  const name = (tid: string) => teams.find((t) => t.id === tid)?.name;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-3xl font-bold">{ev.data?.title ?? 'En vivo'}</h1>
        <Link href={`/events/${id}`} className="btn-ghost">
          Evento
        </Link>
      </div>

      {streaming && (
        <a
          href={streamLink(ev.data?.streamUrl)}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-primary w-full py-3 text-base"
        >
          🔴 Ver en vivo
          <span className="sr-only"> (se abre en una pestaña nueva)</span>
        </a>
      )}

      {cancelled && (
        <div role="alert" className="card border-red-300 bg-red-50 text-red-800">
          <p className="font-semibold">Esta pichanga fue cancelada.</p>
          {ev.data?.cancellationReason && <p className="text-sm">Motivo: {ev.data.cancellationReason}</p>}
        </div>
      )}

      {cancelled ? null : current ? (
        <Match key={current.id} m={current} isHost={isHost} restorable={restorable} reload={live.reload} />
      ) : (
        <p className="card text-sm text-stone-600">Aún no hay partido en curso. El host debe generar los equipos.</p>
      )}

      <section className="card" aria-labelledby="hist">
        <h2 id="hist" className="mb-2 font-semibold">
          Resultados
        </h2>
        {history.length === 0 ? (
          <p className="text-sm text-stone-500">Todavía no hay partidos finalizados.</p>
        ) : (
          <ol className="space-y-1 text-sm">
            {history.map((h) => (
              <li key={h.id}>
                #{h.sequence} {h.teamA.name} {h.scoreA} - {h.scoreB} {h.teamB.name}{' '}
                <span className="text-stone-500">→ {h.winnerTeamId && name(h.winnerTeamId)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
