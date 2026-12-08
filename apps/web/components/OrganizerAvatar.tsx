'use client';

import { useState } from 'react';
import { organizerLogoUrl } from '@/lib/api';

// Colores de fondo con texto blanco/oscuro de buen contraste, estables por organizador.
const PALETTE = [
  ['#c2410c', '#ffffff'],
  ['#1d4ed8', '#ffffff'],
  ['#0f766e', '#ffffff'],
  ['#7e22ce', '#ffffff'],
  ['#be123c', '#ffffff'],
  ['#ca8a04', '#1c1917'],
  ['#15803d', '#ffffff'],
  ['#0e7490', '#ffffff'],
] as const;

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  return h;
}

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? (words[0]?.[0] ?? '') + (words[1]?.[0] ?? '') : name.trim().slice(0, 2);
  return letters.toUpperCase();
}

interface Props {
  id: string;
  name: string;
  logoVersion?: number | null;
  /** Tamaño en px. */
  size?: number;
}

/**
 * Logo del organizador; si no subió uno (o falla la carga) muestra un círculo con sus iniciales.
 * Es decorativo: el nombre siempre aparece como texto al lado, así que el alt va vacío.
 */
export function OrganizerAvatar({ id, name, logoVersion, size = 40 }: Props) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size };

  if (logoVersion && !failed) {
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        src={organizerLogoUrl(id, logoVersion)}
        alt=""
        width={size}
        height={size}
        style={style}
        className="shrink-0 rounded-full border border-stone-200 bg-white object-cover"
        onError={() => setFailed(true)}
      />
    );
  }
  const [bg, fg] = PALETTE[hash(name) % PALETTE.length] ?? PALETTE[0];
  return (
    <span
      aria-hidden="true"
      style={{ ...style, background: bg, color: fg, fontSize: size * 0.4 }}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-display font-extrabold tracking-wide"
    >
      {initials(name)}
    </span>
  );
}
