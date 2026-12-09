'use client';

import type { ReactNode } from 'react';

export function ErrorMsg({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      {error}
    </p>
  );
}

export function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children}
    </div>
  );
}

export function Badge({ children, tone = 'stone' }: { children: ReactNode; tone?: 'stone' | 'green' | 'orange' | 'red' | 'blue' }) {
  const tones = {
    stone: 'bg-stone-100 text-stone-700',
    green: 'bg-green-100 text-green-800',
    orange: 'bg-orange-100 text-orange-800',
    red: 'bg-red-100 text-red-800',
    blue: 'bg-blue-100 text-blue-800',
  };
  return <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>;
}

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('es-PE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtTime = (d: Date) => d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
/** "mié, 11 nov., 07:00 p. m. – 09:00 p. m.": el horario indica cuándo empieza y cuándo termina. */
export const fmtRange = (iso: string, durationMin: number) => `${fmtDate(iso)} – ${fmtTime(new Date(new Date(iso).getTime() + durationMin * 60_000))}`;
type Status = 'ABIERTO' | 'EN_CURSO' | 'FINALIZADO' | 'CANCELADO';
/**
 * Estado que se muestra. Una pichanga cuyo horario ya pasó pero nadie cerró (sigue ABIERTO, o EN_CURSO hace más de
 * 12 h) se muestra como TERMINÓ: el horario manda. El estado real no cambia.
 */
export function displayStatus(e: { status: Status; startsAt: string; durationMin: number }): { label: string; tone: 'green' | 'orange' | 'stone' | 'red' } {
  const start = new Date(e.startsAt).getTime();
  const ended = start + e.durationMin * 60_000 < Date.now();
  if (e.status === 'ABIERTO' && ended) return { label: 'TERMINÓ', tone: 'stone' };
  if (e.status === 'EN_CURSO' && start < Date.now() - 12 * 3_600_000) return { label: 'TERMINÓ', tone: 'stone' };
  if (e.status === 'EN_CURSO') return { label: 'EN VIVO', tone: 'orange' };
  return { label: e.status, tone: e.status === 'ABIERTO' ? 'green' : e.status === 'CANCELADO' ? 'red' : 'stone' };
}
export function StatusBadge({ e }: { e: { status: Status; startsAt: string; durationMin: number } }) {
  const s = displayStatus(e);
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
