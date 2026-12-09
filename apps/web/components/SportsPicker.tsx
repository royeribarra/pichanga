'use client';

import { useId } from 'react';
import { SportIcon } from '@/components/SportIcon';
import { SPORT_STYLE } from '@/lib/sport-style';
import { POSITIONS_BY_SPORT, SPORT_OPTIONS, type Sport, type SportProfile } from '@/lib/types';

interface Props {
  value: SportProfile[];
  onChange: (next: SportProfile[]) => void;
  legend?: string;
}

/**
 * Elige los deportes que juegas y, para cada uno que tenga posiciones, una posición opcional.
 * Siempre queda al menos un deporte marcado.
 */
export function SportsPicker({ value, onChange, legend = '¿Qué deportes juegas?' }: Props) {
  const uid = useId();

  function toggle(sport: Sport, on: boolean) {
    const next = on ? [...value, { sport, position: null }] : value.filter((s) => s.sport !== sport);
    if (next.length > 0) onChange(next);
  }

  const setPosition = (sport: Sport, position: string) =>
    onChange(value.map((s) => (s.sport === sport ? { ...s, position: position || null } : s)));

  return (
    <fieldset className="space-y-3">
      <legend className="label">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {SPORT_OPTIONS.map((o) => {
          const on = value.some((s) => s.sport === o.value);
          return (
            <label
              key={o.value}
              className={`flex cursor-pointer items-center gap-2 rounded-full border-2 px-4 py-2 text-sm font-bold transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600 ${
                on ? `${SPORT_STYLE[o.value].selected} text-stone-900` : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
              }`}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={on}
                // El último deporte marcado no se puede quitar: se exige al menos uno.
                disabled={on && value.length === 1}
                onChange={(e) => toggle(o.value, e.target.checked)}
              />
              <SportIcon sport={o.value} label={o.label} showLabel />
              {on && <span aria-hidden="true">✓</span>}
            </label>
          );
        })}
      </div>

      {value.map((s) => {
        const options = POSITIONS_BY_SPORT[s.sport];
        if (options.length === 0) return null;
        const label = SPORT_OPTIONS.find((o) => o.value === s.sport)?.label ?? s.sport;
        const id = `${uid}-${s.sport}`;
        return (
          <div key={s.sport}>
            <label htmlFor={id} className="label">
              Posición en {label} <span className="font-normal text-stone-600">(opcional)</span>
            </label>
            <select id={id} className="input" value={s.position ?? ''} onChange={(e) => setPosition(s.sport, e.target.value)}>
              <option value="">Sin definir</option>
              {options.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        );
      })}
      <p className="text-xs text-stone-600">Puedes elegir más de un deporte y cambiarlo después en tu perfil.</p>
    </fieldset>
  );
}
