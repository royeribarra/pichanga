'use client';

import { CoinIcon } from '@/components/CoinIcon';
import { useLiveResource } from '@/lib/hooks';
import type { PublicParticipants } from '@/lib/types';

/**
 * Lista pública de participantes (se ve sin iniciar sesión y se actualiza sola).
 * Solo muestra el nombre y, cuando el organizador cobra por fuera, la moneda de quien ya pagó.
 */
export function ParticipantList({ eventId, finished = false }: { eventId: string; finished?: boolean }) {
  const { data, loading } = useLiveResource<PublicParticipants>(`/events/${eventId}/participants`, eventId);
  if (loading || !data) return null;

  const main = data.items.filter((i) => !i.substitute);
  const subs = data.items.filter((i) => i.substitute);
  if (main.length === 0 && subs.length === 0) {
    return data.hostManaged && !finished ? (
      <section className="card" aria-labelledby="lista">
        <h2 id="lista" className="mb-1 font-semibold">
          Lista de participantes
        </h2>
        <p className="text-sm text-stone-600">El organizador todavía no armó la lista. Vuelve a revisar más tarde.</p>
      </section>
    ) : null;
  }

  return (
    <section className="card" aria-labelledby="lista">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="lista" className="font-semibold">
          {data.hostManaged ? 'Lista de participantes' : 'Confirmados'}{' '}
          <span className="font-sans text-sm font-normal text-stone-600">
            {main.length}/{data.capacity}
          </span>
        </h2>
        {data.hostManaged && (
          <p className="text-xs text-stone-600">
            <CoinIcon size={16} /> = ya pagó ({data.paidCount} de {main.length})
          </p>
        )}
      </div>

      <ol className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {main.map((i) => (
          <li key={`m${i.n}`} className="flex items-baseline gap-2">
            <span className="w-6 shrink-0 text-right tabular-nums text-stone-500">{i.n}.</span>
            <span className="min-w-0 break-words font-medium">{i.name}</span>
            {i.paid && (
              <span title="Ya pagó">
                <CoinIcon />
                <span className="sr-only"> pagó</span>
              </span>
            )}
          </li>
        ))}
      </ol>

      {subs.length > 0 && (
        <>
          <h3 className="mt-4 text-sm font-semibold text-stone-700">Suplentes</h3>
          <p className="mb-1 text-xs text-stone-600">Entran si alguien se baja.</p>
          <ol className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {subs.map((i) => (
              <li key={`s${i.n}`} className="flex items-baseline gap-2 text-stone-700">
                <span className="w-6 shrink-0 text-right tabular-nums text-stone-500">{i.n}.</span>
                <span className="min-w-0 break-words">{i.name}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
