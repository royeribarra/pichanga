import { FootballPosition, Position, Sport } from './enums';

export interface SportConfig {
  label: string;
  /**
   * true si el motor de juego (equipos balanceados, partidos, rotación, marcador) existe para el deporte.
   * Sin motor, el evento igual gestiona convocatoria, cupos, pagos y check-in.
   */
  engineEnabled: boolean;
  /** Posiciones válidas en este deporte. La posición del jugador es opcional; vacío = el deporte no tiene posiciones. */
  positions: readonly string[];
}

/** Catálogo de deportes. Para habilitar fútbol: implementar su motor y poner engineEnabled en true. */
export const SPORTS: Record<Sport, SportConfig> = {
  [Sport.BASQUETBOL]: { label: 'Básquetbol', engineEnabled: true, positions: Object.values(Position) },
  [Sport.FUTBOL]: { label: 'Fútbol', engineEnabled: false, positions: Object.values(FootballPosition) },
  [Sport.OTRO]: { label: 'Otro', engineEnabled: false, positions: [] },
};

/** Deporte de un jugador y su posición opcional (fila de la tabla user_sports). */
export interface SportProfileLike {
  sport: Sport;
  position: string | null;
}

type WithProfiles = { sportProfiles?: SportProfileLike[] } | null | undefined;

/** Posición del usuario en un deporte, o null si no juega ese deporte o no la definió. */
export function positionIn(user: WithProfiles, sport: Sport): string | null {
  return user?.sportProfiles?.find((p) => p.sport === sport)?.position ?? null;
}

/** Deportes del usuario con su posición, en el orden del catálogo (estable para la interfaz). */
export function profilesView(user: WithProfiles): SportProfileLike[] {
  const order = Object.values(Sport);
  return (user?.sportProfiles ?? [])
    .map((p) => ({ sport: p.sport, position: p.position ?? null }))
    .sort((a, b) => order.indexOf(a.sport) - order.indexOf(b.sport));
}
