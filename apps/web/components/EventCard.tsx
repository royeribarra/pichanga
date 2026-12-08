import Link from 'next/link';
import { OrganizerAvatar } from '@/components/OrganizerAvatar';
import { SportIcon } from '@/components/SportIcon';
import { Badge, fmtDate } from '@/components/ui';
import type { PichangaEvent } from '@/lib/types';

const TONE = { ABIERTO: 'green', EN_CURSO: 'orange', FINALIZADO: 'stone', CANCELADO: 'red' } as const;

/** Lugar legible con enlace a Maps. Va fuera del enlace principal de la tarjeta (no se anidan enlaces). */
export function LocationLine({ e }: { e: Pick<PichangaEvent, 'locationName' | 'locationUrl'> }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-stone-700">
      <span>
        <span aria-hidden="true">📍</span> <span className="sr-only">Lugar: </span>
        <strong className="font-semibold">{e.locationName ?? 'Ubicación en el mapa'}</strong>
      </span>
      <a
        href={e.locationUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="relative z-10 font-semibold text-brand-700 underline"
      >
        Ver en Maps<span className="sr-only"> (se abre en una pestaña nueva)</span>
      </a>
    </p>
  );
}

/**
 * Tarjeta de pichanga. El título es un enlace "estirado" que cubre toda la tarjeta, y el enlace a Maps
 * queda por encima (z-10), así se puede tocar sin entrar al evento.
 */
export function EventCard({ e, showOrganizer = true }: { e: PichangaEvent; showOrganizer?: boolean }) {
  return (
    <article className="card relative space-y-1.5 transition hover:border-brand-500">
      <div className="flex items-start gap-3">
        {showOrganizer && <OrganizerAvatar id={e.organizer.id} name={e.organizer.name} logoVersion={e.organizer.logoVersion} size={44} />}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="min-w-0">
              <Link href={`/events/${e.id}`} className="after:absolute after:inset-0 after:content-[''] hover:underline">
                {e.title}
              </Link>
            </h3>
            <Badge tone={TONE[e.status]}>{e.status === 'EN_CURSO' ? 'EN VIVO' : e.status}</Badge>
          </div>
          {showOrganizer && <p className="text-sm font-semibold text-stone-600">{e.organizer.name}</p>}
        </div>
      </div>
      <LocationLine e={e} />
      <p className="text-sm text-stone-600">
        <SportIcon sport={e.sport} label={e.sportLabel} /> · {fmtDate(e.startsAt)} · {e.durationMin} min · S/ {e.fee}
      </p>
      <p className="text-sm text-stone-600">
        Cupos: {e.taken}/{e.maxCapacity}
        {e.waitlist > 0 && ` · ${e.waitlist} en espera`}
      </p>
    </article>
  );
}
