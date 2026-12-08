import { MAX_CONSECUTIVE_WINS, PLAYERS_ON_COURT } from './enums';

export interface RotationInput {
  teamIds: string[]; // todos los equipos del evento
  teamAId: string;
  teamBId: string;
  winnerId: string;
  /** Victorias consecutivas del ganador ANTES de este partido. */
  winnerPrevStreak: number;
}

export interface RotationResult {
  winnerStreak: number;
  /** Si el ganador debe salir por alcanzar el máximo de victorias seguidas. */
  winnerMustRest: boolean;
  nextTeamAId: string;
  nextTeamBId: string;
  loserId: string;
  waitingId: string | null;
}

/**
 * "Rey de la Pista" equitativo (sección 3.3):
 *  - 1 victoria: el ganador se queda y enfrenta al que esperaba.
 *  - 2 victorias consecutivas: sale obligatoriamente; juegan los otros dos.
 *  - Con solo 2 equipos no hay banca de equipos: se sigue jugando entre ellos.
 */
export function nextRotation(i: RotationInput): RotationResult {
  const loserId = i.winnerId === i.teamAId ? i.teamBId : i.teamAId;
  const waitingId = i.teamIds.find((t) => t !== i.teamAId && t !== i.teamBId) ?? null;
  const streak = i.winnerPrevStreak + 1;

  if (!waitingId) {
    return { winnerStreak: streak, winnerMustRest: false, nextTeamAId: i.winnerId, nextTeamBId: loserId, loserId, waitingId };
  }
  if (streak >= MAX_CONSECUTIVE_WINS) {
    return { winnerStreak: 0, winnerMustRest: true, nextTeamAId: loserId, nextTeamBId: waitingId, loserId, waitingId };
  }
  return { winnerStreak: streak, winnerMustRest: false, nextTeamAId: i.winnerId, nextTeamBId: waitingId, loserId, waitingId };
}

export interface LineupMember {
  userId: string;
  queueOrder: number;
  gamesPlayed: number;
}

/**
 * Cola circular de banca (sección 2.3): juegan los 5 con menos partidos;
 * a igualdad, el menor orden de cola. El 6to/7mo entra en el siguiente partido del equipo.
 */
export function pickLineup(members: LineupMember[]): string[] {
  return [...members]
    .sort((a, b) => a.gamesPlayed - b.gamesPlayed || a.queueOrder - b.queueOrder)
    .slice(0, PLAYERS_ON_COURT)
    .map((m) => m.userId);
}
