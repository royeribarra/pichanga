import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { unlink } from 'fs/promises';
import { In, DataSource, EntityManager, LessThan, Repository } from 'typeorm';
import { Match, OrganizerMember, PichangaEvent, Reservation, User } from '../domain/entities';
import { ACTIVE_RESERVATION_STATUSES, CourtStatus, EventStatus, MatchStatus, ReservationStatus, Sport } from '../domain/enums';
import { SPORTS } from '../domain/sports';
import { RealtimeService } from '../realtime/realtime';
import { sniffFile } from '../common/image';
import { CreateEventDto } from './events.dto';

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);

  constructor(
    @InjectRepository(PichangaEvent) private events: Repository<PichangaEvent>,
    @InjectRepository(Reservation) private reservations: Repository<Reservation>,
    @InjectRepository(OrganizerMember) private members: Repository<OrganizerMember>,
    private ds: DataSource,
    private rt: RealtimeService,
  ) {}

  // ---------- Eventos ----------

  async create(hostId: string, dto: CreateEventDto) {
    const baseCapacity = dto.baseCapacity ?? 15;
    const maxCapacity = dto.maxCapacity ?? 20;
    if (maxCapacity < baseCapacity) throw new BadRequestException('maxCapacity debe ser >= baseCapacity');
    if (dto.startsAt.getTime() < Date.now()) throw new BadRequestException('La fecha debe ser futura');
    const organizerId = await this.resolveOrganizer(hostId, dto.organizerId);
    const ev = await this.events.save(
      this.events.create({ ...dto, organizerId, hostId, baseCapacity, maxCapacity, paymentWindowMin: dto.paymentWindowMin ?? 15 }),
    );
    return this.findOne(ev.id, hostId);
  }

  async list(filter: { sport?: Sport; organizerId?: string } = {}) {
    const events = await this.events.find({
      where: { ...(filter.sport && { sport: filter.sport }), ...(filter.organizerId && { organizerId: filter.organizerId }) },
      order: { startsAt: 'ASC' },
      take: 100,
    });
    return Promise.all(events.map((e) => this.view(e)));
  }

  /** El evento se publica bajo el organizador del usuario; solo se pide elegir si pertenece a varios. */
  private async resolveOrganizer(userId: string, requested?: string) {
    const mine = await this.members.find({ where: { userId }, relations: { organizer: true } });
    if (requested) {
      const m = mine.find((x) => x.organizerId === requested);
      if (!m) throw new ForbiddenException('No perteneces a ese organizador');
      if (!m.organizer.active) throw new ForbiddenException('Ese organizador está desactivado y no puede crear pichangas');
      return requested;
    }
    if (mine.length === 0) throw new ForbiddenException('Necesitas ser organizador para crear pichangas');
    const active = mine.filter((x) => x.organizer.active);
    const [first, second] = active;
    if (!first) throw new ForbiddenException('Tu organizador está desactivado y no puede crear pichangas');
    if (second) throw new BadRequestException('Perteneces a varios organizadores: indica cuál (organizerId)');
    return first.organizerId;
  }

  async isAnyOrganizerMember(userId: string) {
    return this.members.exists({ where: { userId } });
  }

  /** Busca jugadores por alias (solo para organizadores; no expone email ni nombre real). */
  async searchPlayers(userId: string, q: string) {
    if (!(await this.isAnyOrganizerMember(userId))) throw new ForbiddenException('Solo organizadores pueden buscar jugadores');
    const term = q.trim().toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`);
    if (term.length < 2) return [];
    const users = await this.ds
      .getRepository(User)
      .createQueryBuilder('u')
      .where("lower(u.alias) LIKE :q ESCAPE '\\'", { q: `%${term}%` })
      .orderBy('u.alias', 'ASC')
      .take(10)
      .getMany();
    return users.map((u) => ({ id: u.id, alias: u.alias, position: u.position, level: u.level }));
  }

  /**
   * Pichangas de todos los organizadores a los que pertenece el usuario (más recientes primero).
   * `createdByMe` distingue las que creó él de las de sus co-hosts.
   */
  async listMine(userId: string) {
    const memberships = await this.members.find({ where: { userId } });
    if (memberships.length === 0) return [];
    const events = await this.events.find({
      where: { organizerId: In(memberships.map((m) => m.organizerId)) },
      order: { startsAt: 'DESC' },
      take: 200,
    });
    if (events.length === 0) return [];
    const pending: { eventId: string; n: string }[] = await this.reservations
      .createQueryBuilder('r')
      .select('r.eventId', 'eventId')
      .addSelect('count(*)', 'n')
      .where('r.eventId IN (:...ids)', { ids: events.map((e) => e.id) })
      .andWhere('r.status = :st', { st: ReservationStatus.COMPROBANTE_ENVIADO })
      .groupBy('r.eventId')
      .getRawMany();
    const pendingBy = new Map(pending.map((p) => [p.eventId, +p.n]));
    return Promise.all(
      events.map(async (e) => ({
        ...(await this.view(e)),
        createdByMe: e.hostId === userId,
        pendingProofs: pendingBy.get(e.id) ?? 0,
      })),
    );
  }

  /** ¿El usuario puede gestionar eventos de este organizador? */
  async isMember(organizerId: string, userId: string) {
    return this.members.exists({ where: { organizerId, userId } });
  }

  async findOne(id: string, userId?: string) {
    const ev = await this.getEvent(id);
    const view = await this.view(ev);
    const mine = userId ? await this.reservations.findOne({ where: { eventId: id, userId } }) : null;
    const canManage = userId ? await this.isMember(ev.organizerId, userId) : false;
    return { ...view, canManage, myReservation: mine ? this.reservationView(mine, true) : null };
  }

  async getEvent(id: string) {
    const ev = await this.events.findOne({ where: { id } });
    if (!ev) throw new NotFoundException('Evento no encontrado');
    return ev;
  }

  async assertHost(eventId: string, userId: string) {
    const ev = await this.getEvent(eventId);
    if (!(await this.isMember(ev.organizerId, userId))) {
      throw new ForbiddenException('Solo los hosts del organizador pueden hacer esto');
    }
    return ev;
  }

  private async view(ev: PichangaEvent) {
    const rows: { status: ReservationStatus; n: string }[] = await this.reservations
      .createQueryBuilder('r')
      .select('r.status', 'status')
      .addSelect('count(*)', 'n')
      .where('r.eventId = :id', { id: ev.id })
      .groupBy('r.status')
      .getRawMany();
    const count = (s: ReservationStatus[]) => rows.filter((r) => s.includes(r.status)).reduce((a, r) => a + +r.n, 0);
    return {
      id: ev.id,
      title: ev.title,
      sport: ev.sport,
      sportLabel: SPORTS[ev.sport].label,
      engineEnabled: SPORTS[ev.sport].engineEnabled,
      organizer: { id: ev.organizer.id, name: ev.organizer.name, logoVersion: ev.organizer.logoUpdatedAt?.getTime() ?? null },
      createdBy: { id: ev.host.id, alias: ev.host.alias },
      startsAt: ev.startsAt,
      durationMin: ev.durationMin,
      locationName: ev.locationName,
      locationUrl: ev.locationUrl,
      baseCapacity: ev.baseCapacity,
      maxCapacity: ev.maxCapacity,
      fee: ev.fee,
      paymentInfo: ev.paymentInfo,
      paymentWindowMin: ev.paymentWindowMin,
      tieBreak: ev.tieBreak,
      status: ev.status,
      streamUrl: ev.streamUrl,
      cancellationReason: ev.cancellationReason,
      statusBeforeCancel: ev.statusBeforeCancel,
      taken: count(ACTIVE_RESERVATION_STATUSES),
      confirmed: count([ReservationStatus.CONFIRMADO]),
      waitlist: count([ReservationStatus.LISTA_ESPERA]),
    };
  }

  async setStatus(eventId: string, userId: string, status: EventStatus) {
    const ev = await this.assertHost(eventId, userId);
    if (status === EventStatus.CANCELADO) throw new BadRequestException('Para cancelar usa la acción de cancelar con motivo');
    if (ev.status === EventStatus.CANCELADO) throw new BadRequestException('El evento está cancelado');
    await this.events.update(eventId, { status });
    this.rt.emit(eventId, 'event');
    return this.findOne(eventId, userId);
  }

  /** Cancela la pichanga completa. Los pagos ya hechos los devuelve el organizador (fuera de la app). */
  async cancelEvent(eventId: string, userId: string, reason?: string) {
    const ev = await this.assertHost(eventId, userId);
    if (ev.status === EventStatus.CANCELADO) throw new BadRequestException('El evento ya está cancelado');
    if (ev.status === EventStatus.FINALIZADO) throw new BadRequestException('El evento ya finalizó');
    await this.applyCancel(ev, reason);
    return this.findOne(eventId, userId);
  }

  /** Cancela las pichangas abiertas o en curso de un organizador (al desactivarlo). Devuelve cuántas. */
  async cancelActiveOfOrganizer(organizerId: string, reason: string) {
    const active = await this.events.find({
      where: { organizerId, status: In([EventStatus.ABIERTO, EventStatus.EN_CURSO]) },
    });
    for (const ev of active) await this.applyCancel(ev, reason);
    return active.length;
  }

  private async applyCancel(ev: PichangaEvent, reason?: string) {
    const eventId = ev.id;
    await this.ds.transaction(async (m) => {
      await m.update(PichangaEvent, eventId, {
        status: EventStatus.CANCELADO,
        statusBeforeCancel: ev.status,
        cancellationReason: reason?.trim() || null,
      });
      // Los partidos sin terminar se anulan, conservando marcador y tiempo (incluido el tramo que corría)
      // para poder recuperarlos si se reabre la pichanga.
      const open = await m.find(Match, {
        where: { eventId, status: In([MatchStatus.PENDIENTE, MatchStatus.EN_CURSO, MatchStatus.PAUSADO]) },
      });
      for (const x of open) {
        x.elapsedMs += x.runningSince ? Date.now() - x.runningSince.getTime() : 0;
        x.runningSince = null;
        x.status = MatchStatus.ANULADO;
        x.annulledByEventCancel = true;
        await m.save(Match, x);
      }
    });
    this.rt.emit(eventId, 'event');
    this.rt.emit(eventId, 'match');
  }

  /** Reabre una pichanga cancelada en el estado en que estaba y recupera sus partidos anulados por la cancelación. */
  async reopenEvent(eventId: string, userId: string) {
    const ev = await this.assertHost(eventId, userId);
    if (ev.status !== EventStatus.CANCELADO) throw new BadRequestException('El evento no está cancelado');
    const target = ev.statusBeforeCancel ?? EventStatus.ABIERTO;
    await this.ds.transaction(async (m) => {
      const annulled = await m.find(Match, { where: { eventId, annulledByEventCancel: true } });
      for (const x of annulled) {
        x.status = x.scoreA > 0 || x.scoreB > 0 || x.elapsedMs > 0 ? MatchStatus.PAUSADO : MatchStatus.PENDIENTE;
        x.runningSince = null;
        x.annulledByEventCancel = false;
        await m.save(Match, x);
      }
      await m.update(PichangaEvent, eventId, { status: target, cancellationReason: null, statusBeforeCancel: null });
    });
    // Mientras estuvo cancelado pudieron vencer pagos; se reparte el cupo libre a la lista de espera.
    if (target === EventStatus.ABIERTO) await this.promoteWaitlist(eventId);
    this.rt.emit(eventId, 'event');
    this.rt.emit(eventId, 'match');
    this.rt.emit(eventId, 'reservations');
    return this.findOne(eventId, userId);
  }

  async setLocation(eventId: string, userId: string, locationName: string, locationUrl: string) {
    await this.assertHost(eventId, userId);
    await this.events.update(eventId, { locationName: locationName.trim(), locationUrl });
    this.rt.emit(eventId, 'event');
    return this.findOne(eventId, userId);
  }

  async setStream(eventId: string, userId: string, streamUrl: string | null) {
    await this.assertHost(eventId, userId);
    await this.events.update(eventId, { streamUrl: streamUrl?.trim() || null });
    this.rt.emit(eventId, 'event');
    return this.findOne(eventId, userId);
  }

  // ---------- Reservas ----------

  reservationView(r: Reservation, includeExpiry = false, forHost = false) {
    return {
      id: r.id,
      eventId: r.eventId,
      status: r.status,
      courtStatus: r.courtStatus,
      hasProof: !!r.proofPath,
      expiresAt: includeExpiry || r.status === ReservationStatus.PENDIENTE_PAGO ? r.expiresAt : null,
      createdAt: r.createdAt,
      addedByHost: r.addedByHost,
      feeWaived: r.feeWaived,
      user: r.user
        ? {
            id: r.user.id,
            alias: r.user.alias,
            position: r.user.position,
            level: r.user.level,
            // El nombre real solo lo ve el organizador.
            ...(forHost && { fullName: r.user.name }),
          }
        : undefined,
    };
  }

  /** Serializa operaciones de cupo por evento con un lock de fila. */
  private async withEventLock<T>(eventId: string, fn: (m: EntityManager, ev: PichangaEvent) => Promise<T>) {
    return this.ds.transaction(async (m) => {
      const ev = await m
        .getRepository(PichangaEvent)
        .createQueryBuilder('e')
        .setLock('pessimistic_write')
        .where('e.id = :id', { id: eventId })
        .getOne();
      if (!ev) throw new NotFoundException('Evento no encontrado');
      return fn(m, ev);
    });
  }

  private async activeCount(m: EntityManager, eventId: string) {
    return m.getRepository(Reservation).count({ where: { eventId, status: In(ACTIVE_RESERVATION_STATUSES) } });
  }

  private expiry(ev: PichangaEvent) {
    return new Date(Date.now() + ev.paymentWindowMin * 60_000);
  }

  async join(eventId: string, userId: string) {
    const result = await this.withEventLock(eventId, async (m, ev) => {
      if (ev.status !== EventStatus.ABIERTO) throw new BadRequestException('El evento ya no admite inscripciones');
      const repo = m.getRepository(Reservation);
      const existing = await repo.findOne({ where: { eventId, userId } });
      if (
        existing &&
        [...ACTIVE_RESERVATION_STATUSES, ReservationStatus.LISTA_ESPERA].includes(existing.status)
      ) {
        throw new ConflictException('Ya tienes una reserva en este evento');
      }
      if (existing?.status === ReservationStatus.RECHAZADO) {
        throw new ForbiddenException('El host rechazó tu comprobante. Contáctalo para volver a intentarlo.');
      }
      const full = (await this.activeCount(m, eventId)) >= ev.maxCapacity;
      const r = existing ?? repo.create({ eventId, userId });
      r.status = full ? ReservationStatus.LISTA_ESPERA : ReservationStatus.PENDIENTE_PAGO;
      r.expiresAt = full ? null : this.expiry(ev);
      r.proofPath = null;
      r.courtStatus = CourtStatus.NONE;
      r.queuedAt = new Date();
      return repo.save(r);
    });
    this.rt.emit(eventId, 'reservations');
    return this.reservationView(await this.reservations.findOneOrFail({ where: { id: result.id } }), true);
  }

  async attachProof(reservationId: string, userId: string, path: string) {
    const r = await this.reservations.findOne({ where: { id: reservationId } });
    if (!r || r.userId !== userId) {
      await unlink(path).catch(() => undefined);
      throw new NotFoundException('Reserva no encontrada');
    }
    if (r.status !== ReservationStatus.PENDIENTE_PAGO || (r.expiresAt && r.expiresAt.getTime() < Date.now())) {
      await unlink(path).catch(() => undefined);
      throw new BadRequestException('La ventana de pago expiró o la reserva no admite comprobante');
    }
    if (!(await sniffFile(path))) {
      await unlink(path).catch(() => undefined);
      throw new BadRequestException('El archivo no es una imagen JPG, PNG o WEBP válida');
    }
    const old = r.proofPath;
    r.proofPath = path;
    r.status = ReservationStatus.COMPROBANTE_ENVIADO;
    r.expiresAt = null;
    await this.reservations.save(r);
    if (old) await unlink(old).catch(() => undefined);
    this.rt.emit(r.eventId, 'reservations');
    return this.reservationView(r, true);
  }

  async getProofPath(reservationId: string, userId: string) {
    const r = await this.reservations.findOne({ where: { id: reservationId } });
    if (!r?.proofPath) throw new NotFoundException('Sin comprobante');
    const ev = await this.getEvent(r.eventId);
    if (r.userId !== userId && !(await this.isMember(ev.organizerId, userId))) throw new ForbiddenException();
    return r.proofPath;
  }

  async listForEvent(eventId: string, userId: string) {
    const ev = await this.getEvent(eventId);
    const all = await this.reservations.find({ where: { eventId }, order: { queuedAt: 'ASC' } });
    const isHost = await this.isMember(ev.organizerId, userId);
    // Los no-host solo ven jugadores confirmados (sin datos de pago).
    return all
      .filter((r) => isHost || r.status === ReservationStatus.CONFIRMADO)
      .map((r) => this.reservationView(r, false, isHost));
  }

  /** Organizador: suma a un jugador directamente como CONFIRMADO, con o sin cuota. */
  async addPlayer(eventId: string, hostId: string, userId: string, feeWaived: boolean) {
    await this.assertHost(eventId, hostId);
    const saved = await this.withEventLock(eventId, async (m, ev) => {
      if (ev.status !== EventStatus.ABIERTO) {
        throw new BadRequestException('Solo se puede agregar jugadores antes de armar los equipos');
      }
      if (!(await m.exists(User, { where: { id: userId } }))) throw new NotFoundException('Jugador no encontrado');
      const repo = m.getRepository(Reservation);
      const existing = await repo.findOne({ where: { eventId, userId } });
      if (existing?.status === ReservationStatus.CONFIRMADO) throw new ConflictException('Ya está confirmado en este evento');
      const holdsSpot = !!existing && ACTIVE_RESERVATION_STATUSES.includes(existing.status);
      if (!holdsSpot && (await this.activeCount(m, eventId)) >= ev.maxCapacity) {
        throw new BadRequestException('El evento está lleno');
      }
      const r = existing ?? repo.create({ eventId, userId });
      r.status = ReservationStatus.CONFIRMADO;
      r.expiresAt = null;
      r.addedByHost = true;
      r.feeWaived = feeWaived;
      r.courtStatus = CourtStatus.NONE;
      if (!existing) r.queuedAt = new Date();
      return repo.save(r);
    });
    this.rt.emit(eventId, 'reservations');
    return this.reservationView(await this.reservations.findOneOrFail({ where: { id: saved.id } }), false, true);
  }

  /** Host: CONFIRMAR o RECHAZAR el comprobante. */
  async decide(reservationId: string, hostId: string, action: 'CONFIRMAR' | 'RECHAZAR') {
    const r = await this.reservations.findOne({ where: { id: reservationId } });
    if (!r) throw new NotFoundException('Reserva no encontrada');
    await this.assertHost(r.eventId, hostId);
    if (r.status !== ReservationStatus.COMPROBANTE_ENVIADO) {
      throw new BadRequestException('Solo se pueden validar reservas con comprobante enviado');
    }
    r.status = action === 'CONFIRMAR' ? ReservationStatus.CONFIRMADO : ReservationStatus.RECHAZADO;
    await this.reservations.save(r);
    if (action === 'RECHAZAR') await this.promoteWaitlist(r.eventId);
    this.rt.emit(r.eventId, 'reservations');
    return this.reservationView(r);
  }

  async cancel(reservationId: string, userId: string) {
    const r = await this.reservations.findOne({ where: { id: reservationId } });
    if (!r || r.userId !== userId) throw new NotFoundException('Reserva no encontrada');
    if (![...ACTIVE_RESERVATION_STATUSES, ReservationStatus.LISTA_ESPERA].includes(r.status)) {
      throw new BadRequestException('La reserva ya no está activa');
    }
    const freed = ACTIVE_RESERVATION_STATUSES.includes(r.status);
    r.status = ReservationStatus.CANCELADO;
    r.expiresAt = null;
    await this.reservations.save(r);
    if (freed) await this.promoteWaitlist(r.eventId);
    this.rt.emit(r.eventId, 'reservations');
    return this.reservationView(r);
  }

  async checkin(reservationId: string, hostId: string, courtStatus: CourtStatus) {
    const r = await this.reservations.findOne({ where: { id: reservationId } });
    if (!r) throw new NotFoundException('Reserva no encontrada');
    await this.assertHost(r.eventId, hostId);
    if (r.status !== ReservationStatus.CONFIRMADO) throw new BadRequestException('Solo jugadores confirmados');
    r.courtStatus = courtStatus;
    await this.reservations.save(r);
    this.rt.emit(r.eventId, 'reservations');
    return this.reservationView(r);
  }

  /** Promueve a la lista de espera (en orden de llegada) mientras haya cupo. */
  async promoteWaitlist(eventId: string) {
    await this.withEventLock(eventId, async (m, ev) => {
      if (ev.status !== EventStatus.ABIERTO) return;
      const repo = m.getRepository(Reservation);
      let free = ev.maxCapacity - (await this.activeCount(m, eventId));
      if (free <= 0) return;
      const queue = await repo.find({
        where: { eventId, status: ReservationStatus.LISTA_ESPERA },
        order: { queuedAt: 'ASC' },
        take: free,
      });
      for (const r of queue) {
        r.status = ReservationStatus.PENDIENTE_PAGO;
        r.expiresAt = this.expiry(ev);
        await repo.save(r);
        free--;
      }
    });
  }

  /** Libera cupos cuya ventana de pago venció sin comprobante. */
  @Cron(CronExpression.EVERY_30_SECONDS)
  async expirePending() {
    try {
      const expired = await this.reservations.find({
        where: { status: ReservationStatus.PENDIENTE_PAGO, expiresAt: LessThan(new Date()) },
      });
      const touched = new Set<string>();
      for (const r of expired) {
        // update condicional: evita pisar un comprobante recién subido
        const res = await this.reservations.update(
          { id: r.id, status: ReservationStatus.PENDIENTE_PAGO },
          { status: ReservationStatus.CANCELADO_EXPIRADO, expiresAt: null },
        );
        if (res.affected) touched.add(r.eventId);
      }
      for (const eventId of touched) {
        await this.promoteWaitlist(eventId);
        this.rt.emit(eventId, 'reservations');
      }
    } catch (e) {
      this.logger.error('Error expirando reservas', e as Error);
    }
  }
}
