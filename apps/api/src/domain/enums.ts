export enum Position {
  PG = 'PG', // Base
  SG = 'SG', // Escolta
  SF = 'SF', // Alero
  PF = 'PF', // Ala-Pívot
  C = 'C', // Pívot
}

export enum Sport {
  BASQUETBOL = 'BASQUETBOL',
  FUTBOL = 'FUTBOL',
  OTRO = 'OTRO',
}

export enum UserRole {
  USER = 'USER',
  ADMIN = 'ADMIN',
}

export enum RequestStatus {
  PENDIENTE = 'PENDIENTE',
  APROBADA = 'APROBADA',
  RECHAZADA = 'RECHAZADA',
}

export enum OrganizerRole {
  OWNER = 'OWNER',
  HOST = 'HOST',
}

/** Posiciones de fútbol (sección 6 de la especificación). */
export enum FootballPosition {
  GK = 'GK', // Arquero
  DF = 'DF', // Defensa
  MF = 'MF', // Mediocampista
  FW = 'FW', // Delantero
}

export enum EventStatus {
  ABIERTO = 'ABIERTO',
  EN_CURSO = 'EN_CURSO',
  FINALIZADO = 'FINALIZADO',
  CANCELADO = 'CANCELADO',
}

export enum ReservationStatus {
  PENDIENTE_PAGO = 'PENDIENTE_PAGO',
  COMPROBANTE_ENVIADO = 'COMPROBANTE_ENVIADO',
  CONFIRMADO = 'CONFIRMADO',
  RECHAZADO = 'RECHAZADO',
  CANCELADO_EXPIRADO = 'CANCELADO_EXPIRADO',
  CANCELADO = 'CANCELADO',
  LISTA_ESPERA = 'LISTA_ESPERA',
}

/** Estados que ocupan un cupo. */
export const ACTIVE_RESERVATION_STATUSES = [
  ReservationStatus.PENDIENTE_PAGO,
  ReservationStatus.COMPROBANTE_ENVIADO,
  ReservationStatus.CONFIRMADO,
];

export enum CourtStatus {
  NONE = 'NONE',
  CHECKED_IN = 'CHECKED_IN',
  NO_SHOW = 'NO_SHOW',
}

export enum TieBreak {
  MUERTE_SUBITA = 'MUERTE_SUBITA',
  TIROS_LIBRES = 'TIROS_LIBRES',
}

export enum MatchStatus {
  PENDIENTE = 'PENDIENTE',
  EN_CURSO = 'EN_CURSO',
  PAUSADO = 'PAUSADO',
  FINALIZADO = 'FINALIZADO',
  /** Descartado sin contar para estadísticas ni rotación. */
  ANULADO = 'ANULADO',
}

export enum LevelVerdict {
  MAS_ALTO = 'MAS_ALTO',
  CORRECTO = 'CORRECTO',
  MAS_BAJO = 'MAS_BAJO',
}

/** Constantes de la dinámica de partido (sección 3). */
export const MATCH_DURATION_SEC = 7 * 60;
export const MATCH_TARGET_POINTS = 11;
export const MAX_CONSECUTIVE_WINS = 2;
export const PLAYERS_ON_COURT = 5;
