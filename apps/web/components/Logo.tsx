/**
 * Marca de Pichanga: una "P" cuyo trazo redondo es una pelota con costuras neutras (no representa un deporte en
 * particular). El mismo dibujo está en app/icon.svg, que Next sirve como favicon.
 */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" focusable="false" className="shrink-0">
      <rect width="48" height="48" rx="12" fill="#f97316" />
      <rect x="11" y="9" width="7.5" height="30" rx="3.75" fill="#fff" />
      <circle cx="27.5" cy="19.5" r="10.5" fill="#fff" />
      <path
        d="M20.2 12.7c4.6 2.6 4.6 11 0 13.6M34.8 12.7c-4.6 2.6-4.6 11 0 13.6"
        fill="none"
        stroke="#f97316"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Marca más el nombre. El nombre es texto real, así que la marca va oculta a lectores de pantalla.
 * `compact`: en celular (< sm) muestra solo la marca; el nombre sigue disponible para lectores de pantalla.
 */
export function Logo({ size = 32, className = '', compact = false }: { size?: number; className?: string; compact?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark size={size} />
      <span className={compact ? 'sr-only sm:not-sr-only' : ''}>Pichanga</span>
    </span>
  );
}
