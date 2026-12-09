import { SPORT_STYLE } from '@/lib/sport-style';
import type { Sport } from '@/lib/types';

const ICON: Record<Sport, string> = { BASQUETBOL: '🏀', FUTBOL: '⚽', OTRO: '🏅' };

interface Props {
  sport: Sport;
  /** Nombre del deporte (para lectores de pantalla y tooltip). */
  label: string;
  /** Muestra también el nombre en texto (útil donde hay espacio, p. ej. el detalle del evento). */
  showLabel?: boolean;
  /** Etiqueta con el color del deporte (verde fútbol, naranja básquet, azul otro). */
  chip?: boolean;
}

/** Ícono del deporte. Solo con ícono, el nombre queda disponible como texto accesible y tooltip. */
export function SportIcon({ sport, label, showLabel = false, chip = false }: Props) {
  const tone = chip ? `rounded-full px-2 py-0.5 text-xs font-bold ring-1 ${SPORT_STYLE[sport].chip}` : '';
  return (
    <span className={`inline-flex items-center gap-1 ${tone}`} title={label}>
      <span aria-hidden="true">{ICON[sport]}</span>
      {showLabel ? <span>{label}</span> : <span className="sr-only">{label}</span>}
    </span>
  );
}
