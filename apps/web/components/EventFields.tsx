'use client';

import { useState } from 'react';
import { Field } from '@/components/ui';
import { SPORT_OPTIONS } from '@/lib/types';

/**
 * Campos comunes para crear una pichanga o una serie de horarios. Es no controlado: el formulario padre
 * lee los valores con FormData y los convierte con `readCommon`.
 */
export function EventFields({ series = false, defaultSport = 'BASQUETBOL' }: { series?: boolean; defaultSport?: string }) {
  const [sport, setSport] = useState(defaultSport);
  const [hostManaged, setHostManaged] = useState(true);
  const basket = sport === 'BASQUETBOL';

  return (
    <>
      <Field label="Deporte" id="sport">
        <select id="sport" name="sport" className="input" value={sport} onChange={(e) => setSport(e.target.value)}>
          {SPORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>

      {!basket && (
        <div className="space-y-2 rounded-xl border border-stone-200 p-3">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="hostManaged" className="mt-1 h-4 w-4" checked={hostManaged} onChange={(e) => setHostManaged(e.target.checked)} />
            <span>
              <strong>Yo armo la lista de participantes.</strong> Puedes escribir nombres de jugadores sin cuenta y marcar con una moneda a quien ya te pagó. Los
              jugadores con cuenta también pueden apuntarse solos y subir su comprobante, que tú confirmas. Todos ven la lista en la página del evento.
            </span>
          </label>
          {!hostManaged && (
            <p role="note" className="text-sm text-amber-800">
              Sin esta opción, los jugadores se inscriben con cuenta y suben su comprobante, como en básquetbol, pero sin equipos ni marcador.
            </p>
          )}
        </div>
      )}

      <Field label="Título" id="title">
        <input id="title" name="title" required minLength={3} maxLength={100} className="input" placeholder={basket ? 'Pichanga sábado' : 'Fútbol 7 de la noche'} />
      </Field>
      <Field label="Duración (min)" id="durationMin">
        <input id="durationMin" name="durationMin" type="number" min={15} max={480} defaultValue={basket ? 120 : 60} required className="input" />
      </Field>
      <Field label="Lugar (lo verán en el listado, sin entrar al evento)" id="locationName">
        <input id="locationName" name="locationName" required minLength={3} maxLength={120} className="input" placeholder="Parque Kennedy, Miraflores" />
      </Field>
      <Field label="Ubicación (link de Google Maps)" id="locationUrl">
        <input id="locationUrl" name="locationUrl" type="url" required className="input" placeholder="https://maps.google.com/..." />
      </Field>

      {/* key = deporte: al cambiarlo se reinician los valores por defecto del cupo */}
      <div key={sport} className="grid gap-4 sm:grid-cols-2">
        <Field label={basket ? 'Cupo base (3 equipos de 5)' : 'Cupo (titulares)'} id="baseCapacity">
          <input id="baseCapacity" name="baseCapacity" type="number" min={basket ? 10 : 2} max={basket ? 20 : 60} defaultValue={basket ? 15 : 14} required className="input" />
        </Field>
        <Field label={basket ? 'Cupo extendido (máx. 20)' : 'Cupo máximo (el resto queda como suplente)'} id="maxCapacity">
          <input id="maxCapacity" name="maxCapacity" type="number" min={basket ? 10 : 2} max={basket ? 20 : 60} defaultValue={basket ? 20 : 14} required className="input" />
        </Field>
        <Field label="Cuota por jugador (S/)" id="fee">
          <input id="fee" name="fee" type="number" min={0} step="0.5" defaultValue={10} required className="input" />
        </Field>
        {!series && (
          <Field label="Ventana de pago (min)" id="paymentWindowMin">
            <input id="paymentWindowMin" name="paymentWindowMin" type="number" min={1} max={1440} defaultValue={15} required className="input" />
          </Field>
        )}
      </div>

      <Field label="Medios de pago (Yape, Plin, transferencia)" id="paymentInfo">
        <textarea id="paymentInfo" name="paymentInfo" required minLength={3} maxLength={500} rows={3} className="input" placeholder="Yape/Plin: 999 999 999 (Nombre Apellido)" />
      </Field>

      {basket && !series && (
        <Field label="Desempate si hay empate al acabar el tiempo" id="tieBreak">
          <select id="tieBreak" name="tieBreak" defaultValue="MUERTE_SUBITA" className="input">
            <option value="MUERTE_SUBITA">Muerte súbita (primer punto gana)</option>
            <option value="TIROS_LIBRES">Tiros libres alternados</option>
          </select>
        </Field>
      )}
    </>
  );
}

/** Convierte los campos comunes del formulario al cuerpo que espera la API. */
export function readCommon(f: FormData, { series = false }: { series?: boolean } = {}) {
  const sport = String(f.get('sport'));
  const hostManaged = sport !== 'BASQUETBOL' && f.get('hostManaged') === 'on';
  const text = (k: string) => String(f.get(k) ?? '');
  return {
    sport,
    title: text('title'),
    durationMin: Number(f.get('durationMin')),
    locationName: text('locationName'),
    locationUrl: text('locationUrl'),
    baseCapacity: Number(f.get('baseCapacity')),
    maxCapacity: Number(f.get('maxCapacity')),
    fee: Number(f.get('fee')),
    hostManaged,
    paymentInfo: text('paymentInfo'),
    ...(!series && { paymentWindowMin: Number(f.get('paymentWindowMin')) }),
    ...(sport === 'BASQUETBOL' && !series && { tieBreak: text('tieBreak') }),
  };
}
