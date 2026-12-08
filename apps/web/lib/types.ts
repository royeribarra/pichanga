export type Position = 'PG' | 'SG' | 'SF' | 'PF' | 'C';

export const POSITIONS: { value: Position; label: string }[] = [
  { value: 'PG', label: 'Base (PG)' },
  { value: 'SG', label: 'Escolta (SG)' },
  { value: 'SF', label: 'Alero (SF)' },
  { value: 'PF', label: 'Ala-Pívot (PF)' },
  { value: 'C', label: 'Pívot (C)' },
];

export type Sport = 'BASQUETBOL' | 'FUTBOL' | 'OTRO';

export const SPORT_OPTIONS: { value: Sport; label: string; available: boolean }[] = [
  { value: 'BASQUETBOL', label: 'Básquetbol', available: true },
  { value: 'FUTBOL', label: 'Fútbol', available: false },
  { value: 'OTRO', label: 'Otro', available: false },
];

export interface Organizer {
  id: string;
  name: string;
  description: string | null;
  role?: 'OWNER' | 'HOST';
  /** false = desactivado por el administrador (no puede crear pichangas). */
  active?: boolean;
  /** Versión del logo (para caché); null = sin logo, se usa el avatar con iniciales. */
  logoVersion?: number | null;
}

export interface OrganizerRequest {
  id: string;
  name: string;
  description: string | null;
  status: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';
  decisionNote: string | null;
  createdAt: string;
  requester?: { id: string; name: string; email: string };
}

export interface OrganizerDetail extends Organizer {
  myRole: 'OWNER' | 'HOST' | null;
  /** Dueño o administrador. */
  canManageMembers: boolean;
  deactivationReason?: string | null;
  members?: { userId: string; alias: string; name: string; email: string; role: 'OWNER' | 'HOST' }[];
}

export interface User {
  id: string;
  email: string;
  name: string;
  alias: string;
  position: Position;
  level: number;
  role: 'USER' | 'ADMIN';
}

export interface AdminOrganizer {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  active: boolean;
  logoVersion: number | null;
  deactivationReason: string | null;
  owner: { id: string; alias: string; name: string; email: string } | null;
  hosts: number;
  events: number;
  activeEvents: number;
}

export interface AdminUser {
  id: string;
  alias: string;
  name: string;
  email: string;
  role: 'USER' | 'ADMIN';
  position: Position;
  level: number;
  createdAt: string;
  organizers: { id: string; name: string; role: 'OWNER' | 'HOST' }[];
}

export type EventStatus = 'ABIERTO' | 'EN_CURSO' | 'FINALIZADO' | 'CANCELADO';
export type ReservationStatus =
  | 'PENDIENTE_PAGO'
  | 'COMPROBANTE_ENVIADO'
  | 'CONFIRMADO'
  | 'RECHAZADO'
  | 'CANCELADO_EXPIRADO'
  | 'CANCELADO'
  | 'LISTA_ESPERA';
export type CourtStatus = 'NONE' | 'CHECKED_IN' | 'NO_SHOW';

export interface Reservation {
  id: string;
  eventId: string;
  status: ReservationStatus;
  courtStatus: CourtStatus;
  hasProof: boolean;
  expiresAt: string | null;
  addedByHost?: boolean;
  feeWaived?: boolean;
  /** fullName solo lo recibe el organizador. */
  user?: { id: string; alias: string; fullName?: string; position: Position; level: number };
}

export interface PichangaEvent {
  id: string;
  title: string;
  sport: Sport;
  sportLabel: string;
  /** false: el deporte aún no tiene dinámica de juego (solo convocatoria, pagos y check-in). */
  engineEnabled: boolean;
  organizer: { id: string; name: string; logoVersion: number | null };
  /** Lugar legible ("Parque Kennedy, Miraflores"). Puede faltar en eventos antiguos. */
  locationName: string | null;
  canManage: boolean;
  startsAt: string;
  durationMin: number;
  locationUrl: string;
  baseCapacity: number;
  maxCapacity: number;
  fee: number;
  paymentInfo: string;
  paymentWindowMin: number;
  tieBreak: 'MUERTE_SUBITA' | 'TIROS_LIBRES';
  status: EventStatus;
  /** Enlace de transmisión del evento (si el organizador lo configuró). */
  streamUrl: string | null;
  cancellationReason: string | null;
  /** Estado en que estaba antes de cancelarse (para reabrir). */
  statusBeforeCancel: EventStatus | null;
  taken: number;
  confirmed: number;
  waitlist: number;
  myReservation?: Reservation | null;
}

export interface MatchView {
  id: string;
  sequence: number;
  status: 'PENDIENTE' | 'EN_CURSO' | 'PAUSADO' | 'FINALIZADO' | 'ANULADO';
  teamA: { id: string; name: string };
  teamB: { id: string; name: string };
  scoreA: number;
  scoreB: number;
  durationSec: number;
  remainingMs: number;
  running: boolean;
  serverNow: number;
  timeUp: boolean;
  targetReached: boolean;
  tied: boolean;
  winnerTeamId: string | null;
  players: { userId: string; alias: string; position: Position; teamId: string }[];
}

export interface TeamView {
  id: string;
  name: string;
  consecutiveWins: number;
  members: { userId: string; alias: string; position: Position; level: number }[];
}

export interface LiveState {
  teams: TeamView[];
  current: MatchView | null;
  /** Último partido anulado que aún puede reanudarse (null si no hay). */
  restorable: MatchView | null;
  history: MatchView[];
  balance?: { means: number[]; maxDiff: number; balanced: boolean; warnings: string[] };
}

export interface PlayerStats {
  userId: string;
  alias: string;
  pj: number;
  pg: number;
  winRate: number;
  plusMinus: number;
}

export const STATUS_LABEL: Record<ReservationStatus, string> = {
  PENDIENTE_PAGO: 'Pendiente de pago',
  COMPROBANTE_ENVIADO: 'Comprobante en revisión',
  CONFIRMADO: 'Confirmado',
  RECHAZADO: 'Rechazado',
  CANCELADO_EXPIRADO: 'Expirado',
  CANCELADO: 'Cancelado',
  LISTA_ESPERA: 'Lista de espera',
};
