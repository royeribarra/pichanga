import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import {
  CourtStatus,
  EventStatus,
  LevelVerdict,
  MatchStatus,
  OrganizerRole,
  Position,
  RequestStatus,
  Sport,
  UserRole,
  ReservationStatus,
  TieBreak,
} from './enums';

const numeric = {
  to: (v?: number) => v,
  from: (v?: string | null) => (v === null || v === undefined ? v : parseFloat(v)),
};

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ unique: true }) email: string;
  @Column() name: string;
  /** Apodo público en cancha (único, sin distinguir mayúsculas). Nullable solo por datos previos; se rellena al arrancar. */
  @Column({ type: 'varchar', nullable: true, unique: true }) alias: string;
  /** Celular opcional (formato internacional). Privado: solo lo ven el propio usuario, los organizadores de los eventos donde está inscrito y el admin. */
  @Column({ type: 'varchar', length: 16, nullable: true }) phone: string | null;
  /** Cuándo y con qué versión de la política de privacidad dio su consentimiento (prueba de consentimiento). */
  @Column({ type: 'timestamptz', nullable: true }) privacyConsentAt: Date | null;
  @Column({ type: 'varchar', length: 16, nullable: true }) privacyPolicyVersion: string | null;
  /** bcrypt. Las cuentas creadas con Google guardan '!' (no es un hash válido: no se puede entrar con contraseña). */
  @Column({ select: false }) passwordHash: string;
  /** `sub` de la cuenta de Google vinculada (inicio de sesión con Google). Privado: no se expone en la API. */
  @Column({ type: 'varchar', length: 255, nullable: true, unique: true, select: false }) googleSub: string | null;
  @Column({ type: 'enum', enum: UserRole, default: UserRole.USER }) role: UserRole;
  /** false = suspendida por el admin (o eliminada): no puede entrar y sus sesiones abiertas dejan de valer. */
  @Column({ default: true }) active: boolean;
  /** Motivo de la suspensión (solo lo ve el admin). */
  @Column({ type: 'varchar', length: 200, nullable: true }) suspensionReason: string | null;
  /** Fecha de eliminación: la cuenta quedó anonimizada (no se puede deshacer). */
  @Column({ type: 'timestamptz', nullable: true }) deletedAt: Date | null;
  /**
   * @deprecated Reemplazado por `sportProfiles` (tabla user_sports). Se conserva solo para el relleno inicial de
   * esa tabla; no se lee ni se escribe en ningún otro sitio. Se elimina en un cambio posterior.
   */
  @Column({ type: 'enum', enum: Sport, array: true, default: [Sport.BASQUETBOL] }) sports: Sport[];
  /** @deprecated Reemplazado por `user_sports.position`. Mismo motivo que `sports`. */
  @Column({ type: 'enum', enum: Position, default: Position.SF }) position: Position;
  /** Deportes que juega y la posición (opcional) en cada uno. */
  @OneToMany(() => UserSport, (s) => s.user, { eager: true }) sportProfiles: UserSport[];
  /** Nivel 1.0 – 5.0 (autoevaluado, luego calibrado por la comunidad). */
  @Column({ type: 'numeric', precision: 3, scale: 2, default: 3, transformer: numeric })
  level: number;
  @CreateDateColumn() createdAt: Date;
}

/** Tabla pivot jugador-deporte: una fila por (usuario, deporte) con la posición opcional en ese deporte. */
@Entity('user_sports')
@Unique(['userId', 'sport'])
export class UserSport {
  @PrimaryGeneratedColumn('uuid') id: string;
  @ManyToOne(() => User, (u) => u.sportProfiles, { onDelete: 'CASCADE' }) user: User;
  @Index() @Column({ type: 'uuid' }) userId: string;
  @Column({ type: 'enum', enum: Sport }) sport: Sport;
  /** Posición en ese deporte; null = sin definir. Los valores válidos dependen del deporte (ver domain/sports.ts). */
  @Column({ type: 'varchar', length: 8, nullable: true }) position: string | null;
}

/** Marca/entidad que organiza pichangas (p. ej. "Proplay", "Chifafest"). */
@Entity('organizers')
export class Organizer {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ unique: true }) name: string;
  @Column({ type: 'text', nullable: true }) description: string | null;
  /** Número de contacto que el organizador decide publicar (WhatsApp o llamada). Lo ven los usuarios con sesión. */
  @Column({ type: 'varchar', length: 16, nullable: true }) contactPhone: string | null;
  /** false = no puede crear pichangas nuevas ni aparece en el listado público. */
  @Column({ default: true }) active: boolean;
  @Column({ type: 'text', nullable: true }) deactivationReason: string | null;
  @Column({ type: 'timestamptz', nullable: true }) deactivatedAt: Date | null;
  /** Ruta del logo en disco (nunca se expone) y su fecha, usada como versión para el caché del navegador. */
  @Column({ type: 'varchar', nullable: true }) logoPath: string | null;
  @Column({ type: 'timestamptz', nullable: true }) logoUpdatedAt: Date | null;
  @CreateDateColumn() createdAt: Date;
}

/** Solicitud de un usuario para tener su propio organizador; la aprueba un administrador. */
@Entity('organizer_requests')
export class OrganizerRequest {
  @PrimaryGeneratedColumn('uuid') id: string;
  @ManyToOne(() => User, { eager: true }) requester: User;
  @Index() @Column() requesterId: string;
  @Column() name: string;
  @Column({ type: 'text', nullable: true }) description: string | null;
  /** Declaración del solicitante: ya habló con el administrador. No reemplaza la aprobación. */
  @Column({ default: false }) coordinatedWithAdmin: boolean;
  @Column({ type: 'enum', enum: RequestStatus, default: RequestStatus.PENDIENTE }) status: RequestStatus;
  @Column({ type: 'text', nullable: true }) decisionNote: string | null;
  @CreateDateColumn() createdAt: Date;
  @Column({ type: 'timestamptz', nullable: true }) decidedAt: Date | null;
}

/** Usuarios que pueden gestionar los eventos de un organizador. */
@Entity('organizer_members')
@Unique(['organizerId', 'userId'])
export class OrganizerMember {
  @PrimaryGeneratedColumn('uuid') id: string;
  @ManyToOne(() => Organizer, { onDelete: 'CASCADE' }) organizer: Organizer;
  @Index() @Column() organizerId: string;
  @ManyToOne(() => User, { eager: true }) user: User;
  @Index() @Column() userId: string;
  @Column({ type: 'enum', enum: OrganizerRole, default: OrganizerRole.HOST }) role: OrganizerRole;
}

@Entity('events')
export class PichangaEvent {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() title: string;
  @Column({ type: 'enum', enum: Sport, default: Sport.BASQUETBOL }) sport: Sport;
  @ManyToOne(() => Organizer, { eager: true }) organizer: Organizer;
  @Index() @Column() organizerId: string;
  /** Usuario que creó el evento. */
  @ManyToOne(() => User, { eager: true }) host: User;
  @Column() hostId: string;
  @Column({ type: 'timestamptz' }) startsAt: Date;
  @Column({ type: 'int', default: 90 }) durationMin: number;
  /** Nombre legible del lugar ("Parque Kennedy, Miraflores"); se muestra sin tener que abrir el evento. */
  @Column({ type: 'varchar', length: 120, nullable: true }) locationName: string | null;
  @Column() locationUrl: string;
  @Column({ type: 'int', default: 15 }) baseCapacity: number;
  @Column({ type: 'int', default: 20 }) maxCapacity: number;
  @Column({ type: 'numeric', precision: 8, scale: 2, transformer: numeric }) fee: number;
  /** Cuentas de pago (Yape, Plin, transferencia). */
  @Column({ type: 'text' }) paymentInfo: string;
  @Column({ type: 'int', default: 15 }) paymentWindowMin: number;
  @Column({ type: 'enum', enum: TieBreak, default: TieBreak.MUERTE_SUBITA }) tieBreak: TieBreak;
  /** La lista la arma el organizador a mano; los jugadores solo la consultan (sin inscripción ni pagos en la app). */
  @Column({ default: false }) hostManaged: boolean;
  @Column({ type: 'enum', enum: EventStatus, default: EventStatus.ABIERTO }) status: EventStatus;
  /** Enlace de la transmisión en vivo (TikTok, etc.). Si falta se usa el de la plataforma. */
  @Column({ type: 'varchar', nullable: true }) streamUrl: string | null;
  @Column({ type: 'text', nullable: true }) cancellationReason: string | null;
  /** Estado al momento de cancelar; permite reabrir la pichanga donde estaba. */
  @Column({ type: 'enum', enum: EventStatus, nullable: true }) statusBeforeCancel: EventStatus | null;
  @CreateDateColumn() createdAt: Date;
}

@Entity('reservations')
@Unique(['eventId', 'userId'])
export class Reservation {
  @PrimaryGeneratedColumn('uuid') id: string;
  @ManyToOne(() => PichangaEvent, { onDelete: 'CASCADE' }) event: PichangaEvent;
  @Index() @Column() eventId: string;
  /** null = participante sin cuenta, anotado por el organizador solo con un nombre (ver guestName). */
  @ManyToOne(() => User, { eager: true, nullable: true }) user: User | null;
  @Column({ type: 'uuid', nullable: true }) userId: string | null;
  /** Nombre público del participante sin cuenta. */
  @Column({ type: 'varchar', length: 60, nullable: true }) guestName: string | null;
  /** El organizador cobra por fuera y marca aquí quién ya pagó (se muestra como 🪙 en la lista pública). */
  @Column({ default: false }) paid: boolean;
  @Column({ type: 'enum', enum: ReservationStatus, default: ReservationStatus.PENDIENTE_PAGO })
  status: ReservationStatus;
  @Column({ type: 'varchar', nullable: true }) proofPath: string | null;
  @Column({ type: 'timestamptz', nullable: true }) expiresAt: Date | null;
  @Column({ type: 'enum', enum: CourtStatus, default: CourtStatus.NONE })
  courtStatus: CourtStatus;
  /** Agregado directamente por el organizador (sin pasar por el flujo de pago). */
  @Column({ default: false }) addedByHost: boolean;
  /** Exento de la cuota (acuerdo previo con el organizador). */
  @Column({ default: false }) feeWaived: boolean;
  @CreateDateColumn() createdAt: Date;
  /** Orden de llegada a la cola; se reinicia al volver a entrar. */
  @Column({ type: 'timestamptz', default: () => 'now()' }) queuedAt: Date;
}

@Entity('teams')
export class Team {
  @PrimaryGeneratedColumn('uuid') id: string;
  @ManyToOne(() => PichangaEvent, { onDelete: 'CASCADE' }) event: PichangaEvent;
  @Index() @Column() eventId: string;
  @Column() name: string; // "Equipo A"
  @Column({ type: 'int', default: 0 }) consecutiveWins: number;
  @OneToMany(() => TeamMember, (m) => m.team, { eager: true }) members: TeamMember[];
}

@Entity('team_members')
@Unique(['teamId', 'userId'])
export class TeamMember {
  @PrimaryGeneratedColumn('uuid') id: string;
  @ManyToOne(() => Team, (t) => t.members, { onDelete: 'CASCADE' }) team: Team;
  @Index() @Column() teamId: string;
  @ManyToOne(() => User, { eager: true }) user: User;
  @Column() userId: string;
  /** Posición en la cola circular de banca. */
  @Column({ type: 'int' }) queueOrder: number;
}

@Entity('matches')
export class Match {
  @PrimaryGeneratedColumn('uuid') id: string;
  @ManyToOne(() => PichangaEvent, { onDelete: 'CASCADE' }) event: PichangaEvent;
  @Index() @Column() eventId: string;
  @Column({ type: 'int' }) sequence: number;
  @ManyToOne(() => Team, { eager: true }) teamA: Team;
  @Column() teamAId: string;
  @ManyToOne(() => Team, { eager: true }) teamB: Team;
  @Column() teamBId: string;
  @Column({ type: 'int', default: 0 }) scoreA: number;
  @Column({ type: 'int', default: 0 }) scoreB: number;
  @Column({ type: 'enum', enum: MatchStatus, default: MatchStatus.PENDIENTE }) status: MatchStatus;
  @Column({ type: 'int' }) durationSec: number;
  /** Milisegundos acumulados cuando el reloj estuvo corriendo (sin contar el tramo actual). */
  @Column({ type: 'int', default: 0 }) elapsedMs: number;
  /** Momento en que el reloj arrancó por última vez; null si está detenido. */
  @Column({ type: 'timestamptz', nullable: true }) runningSince: Date | null;
  @Column({ type: 'uuid', nullable: true }) winnerTeamId: string | null;
  @CreateDateColumn() createdAt: Date;
  @Column({ type: 'timestamptz', nullable: true }) finishedAt: Date | null;
  /** Anulado como consecuencia de cancelar el evento (se recupera al reabrirlo). */
  @Column({ default: false }) annulledByEventCancel: boolean;
  @OneToMany(() => MatchPlayer, (p) => p.match, { eager: true }) players: MatchPlayer[];
}

@Entity('match_players')
@Unique(['matchId', 'userId'])
export class MatchPlayer {
  @PrimaryGeneratedColumn('uuid') id: string;
  @ManyToOne(() => Match, (m) => m.players, { onDelete: 'CASCADE' }) match: Match;
  @Index() @Column() matchId: string;
  @ManyToOne(() => User, { eager: true }) user: User;
  @Index() @Column() userId: string;
  @Column({ type: 'uuid' }) teamId: string;
}

@Entity('mvp_votes')
@Unique(['eventId', 'voterId'])
export class MvpVote {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) eventId: string;
  @Column({ type: 'uuid' }) voterId: string;
  @Column({ type: 'uuid' }) candidateId: string;
}

@Entity('level_feedback')
@Unique(['eventId', 'voterId', 'targetId'])
export class LevelFeedback {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) eventId: string;
  @Column({ type: 'uuid' }) voterId: string;
  @Column({ type: 'uuid' }) targetId: string;
  @Column({ type: 'enum', enum: LevelVerdict }) verdict: LevelVerdict;
}

/** Suscripción de un navegador/dispositivo a notificaciones push. Un usuario puede tener varias. */
@Entity('push_subscriptions')
export class PushSubscription {
  @PrimaryGeneratedColumn('uuid') id: string;
  @ManyToOne(() => User, { onDelete: 'CASCADE' }) user: User;
  @Index() @Column() userId: string;
  /** URL única que da el servicio push del navegador; identifica al dispositivo. */
  @Column({ type: 'text', unique: true }) endpoint: string;
  @Column({ type: 'text' }) p256dh: string;
  @Column({ type: 'text' }) auth: string;
  @CreateDateColumn() createdAt: Date;
}
export const ALL_ENTITIES = [
  User,
  UserSport,
  Organizer,
  OrganizerMember,
  OrganizerRequest,
  PichangaEvent,
  Reservation,
  Team,
  TeamMember,
  Match,
  MatchPlayer,
  MvpVote,
  LevelFeedback,
  PushSubscription,
];
