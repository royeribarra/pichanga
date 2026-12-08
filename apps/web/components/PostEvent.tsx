'use client';

import { useState } from 'react';
import { ErrorMsg } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLiveResource } from '@/lib/hooks';
import type { PlayerStats } from '@/lib/types';

interface Ratings {
  players: { userId: string; alias: string; mvpVotes: number }[];
  myMvpVote: string | null;
  myFeedback: Record<string, 'MAS_ALTO' | 'CORRECTO' | 'MAS_BAJO'>;
}

const VERDICTS = [
  { v: 'MAS_ALTO', label: 'Más alto' },
  { v: 'CORRECTO', label: 'Correcto' },
  { v: 'MAS_BAJO', label: 'Más bajo' },
] as const;

/** Estadísticas del evento + votación MVP y calibración de nivel (sección 5). */
export function PostEvent({ eventId }: { eventId: string }) {
  const { user } = useAuth();
  const stats = useLiveResource<PlayerStats[]>(`/events/${eventId}/stats`, null);
  const ratings = useLiveResource<Ratings>(user ? `/events/${eventId}/ratings` : null, null);
  const [error, setError] = useState<string | null>(null);

  async function send(path: string, body: unknown) {
    setError(null);
    try {
      await api(path, { method: 'POST', body });
      ratings.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error de conexión');
    }
  }

  const others = ratings.data?.players.filter((p) => p.userId !== user?.id) ?? [];

  return (
    <div className="space-y-4">
      <section className="card overflow-x-auto" aria-labelledby="stats">
        <h2 id="stats" className="mb-2 font-semibold">
          Estadísticas de la jornada
        </h2>
        {stats.data?.length ? (
          <table className="w-full text-left text-sm">
            <thead className="text-stone-500">
              <tr>
                <th scope="col" className="py-1">Jugador</th>
                <th scope="col">PJ</th>
                <th scope="col">PG</th>
                <th scope="col">Win %</th>
                <th scope="col">+/-</th>
                {ratings.data && <th scope="col">MVP</th>}
              </tr>
            </thead>
            <tbody>
              {stats.data.map((s) => (
                <tr key={s.userId} className="border-t border-stone-100">
                  <th scope="row" className="py-1 font-medium">{s.alias}</th>
                  <td>{s.pj}</td>
                  <td>{s.pg}</td>
                  <td>{s.winRate}%</td>
                  <td>{s.plusMinus > 0 ? `+${s.plusMinus}` : s.plusMinus}</td>
                  {ratings.data && <td>{ratings.data.players.find((p) => p.userId === s.userId)?.mvpVotes ?? 0}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-stone-500">Sin partidos finalizados.</p>
        )}
      </section>

      {ratings.data && (
        <section className="card space-y-3" aria-labelledby="votos">
          <h2 id="votos" className="font-semibold">
            Tu voto
          </h2>
          <ErrorMsg error={error} />
          {others.length === 0 ? (
            <p className="text-sm text-stone-500">Solo pueden votar los participantes con check-in.</p>
          ) : (
            <>
              <div>
                <label htmlFor="mvp" className="label">
                  MVP de la jornada
                </label>
                <select
                  id="mvp"
                  className="input"
                  value={ratings.data.myMvpVote ?? ''}
                  disabled={!!ratings.data.myMvpVote}
                  onChange={(e) => e.target.value && send(`/events/${eventId}/mvp`, { candidateId: e.target.value })}
                >
                  <option value="">Elige un jugador…</option>
                  {others.map((p) => (
                    <option key={p.userId} value={p.userId}>
                      {p.alias}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-sm font-medium">¿El nivel del jugador coincide con su juego?</p>
              <ul className="space-y-2">
                {others.map((p) => {
                  const voted = ratings.data!.myFeedback[p.userId];
                  return (
                    <li key={p.userId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span>{p.alias}</span>
                      <span role="group" aria-label={`Nivel de ${p.alias}`} className="flex gap-1">
                        {VERDICTS.map((v) => (
                          <button
                            key={v.v}
                            disabled={!!voted}
                            aria-pressed={voted === v.v}
                            onClick={() => send(`/events/${eventId}/level-feedback`, { targetId: p.userId, verdict: v.v })}
                            className={voted === v.v ? 'btn-primary' : 'btn-ghost'}
                          >
                            {v.label}
                          </button>
                        ))}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}
