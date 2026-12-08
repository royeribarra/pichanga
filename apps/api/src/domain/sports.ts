import { Sport } from './enums';

export interface SportConfig {
  label: string;
  /**
   * true si el motor de juego (equipos balanceados, partidos, rotación, marcador) existe para el deporte.
   * Sin motor, el evento igual gestiona convocatoria, cupos, pagos y check-in.
   */
  engineEnabled: boolean;
}

/** Catálogo de deportes. Para habilitar fútbol: implementar su motor y poner engineEnabled en true. */
export const SPORTS: Record<Sport, SportConfig> = {
  [Sport.BASQUETBOL]: { label: 'Básquetbol', engineEnabled: true },
  [Sport.FUTBOL]: { label: 'Fútbol', engineEnabled: false },
  [Sport.OTRO]: { label: 'Otro', engineEnabled: false },
};
