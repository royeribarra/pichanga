/**
 * Enlace "volver" de la página de una pichanga. La lista de origen se pasa en `?volver=/ruta?filtros` (solo rutas
 * internas) para regresar a la misma pestaña, página y filtros.
 */
const LABELS: [prefix: string, label: string][] = [
  ['/events/joined', 'Mis partidos'],
  ['/events/mine', 'Mis pichangas'],
  ['/organizers/', 'Organizador'],
];
export function eventHref(eventId: string, from?: string) {
  return from ? `/events/${eventId}?volver=${encodeURIComponent(from)}` : `/events/${eventId}`;
}
/** Lee `?volver=` y lo valida: debe ser una ruta interna (empieza con "/" y no con "//"). */
export function backTarget(search: string): { href: string; label: string } {
  const raw = new URLSearchParams(search).get('volver');
  const href = raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
  const label = LABELS.find(([p]) => href.startsWith(p))?.[1] ?? 'Pichangas';
  return { href, label };
}
/** Ruta actual con su query, para pasarla como `volver`. */
export const currentPath = () => window.location.pathname + window.location.search;
